import { writeFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { describeStatus, planSubmission, runStoreSubmit, storeCredentials } from "./store-submit.mjs";

const ENV = {
  MS_STORE_TENANT_ID: "tenant",
  MS_STORE_CLIENT_ID: "client",
  MS_STORE_CLIENT_SECRET: "secret-value",
  MS_STORE_APP_ID: "9NAPPID",
};
const UPLOAD_URL = "https://blob.example/ingestion/x?sv=1&sig=ab+cd%3D";

const json = (body, status = 200) => ({
  ok: status < 300,
  status,
  headers: { get: () => null },
  text: async () => (body === undefined ? "" : JSON.stringify(body)),
  json: async () => body,
});

/** A fake Partner Center: routes by method + path, records every call. */
function fakeStore({ app = {}, published = {}, statuses = ["PreProcessing"], fail = {} } = {}) {
  const calls = [];
  const queue = [...statuses];
  const fetch = async (url, init = {}) => {
    const method = init.method ?? "GET";
    calls.push({ method, url, init });
    const key = `${method} ${url.replace("https://manage.devcenter.microsoft.com/v1.0/my/applications/9NAPPID", "")}`;
    if (fail[key]) return json({ code: "Boom" }, fail[key]);
    if (url.startsWith("https://login.microsoftonline.com/")) return json({ access_token: "tok" });
    if (url.startsWith("https://blob.example/")) return json(undefined, 201);
    if (key === "GET ") return json({ id: "9NAPPID", primaryName: "wasfun.app", lastPublishedApplicationSubmission: { id: "100" }, ...app });
    if (key === "GET /submissions/100") return json({ id: "100", applicationPackages: [{ version: "0.3.17.0" }], ...published });
    if (key === "POST /submissions")
      return json({
        id: "200",
        fileUploadUrl: UPLOAD_URL,
        applicationPackages: [{ fileName: "wasfun.app_0.3.17_x64.msix", fileStatus: "Uploaded", version: "0.3.17.0" }],
        listings: { "en-us": { baseListing: { releaseNotes: "First Microsoft Store release." } } },
      });
    if (key === "PUT /submissions/200") return json(JSON.parse(init.body));
    if (key === "POST /submissions/200/commit") return json({ status: "CommitStarted" });
    if (key.endsWith("/status")) return json({ status: queue.length > 1 ? queue.shift() : queue[0], statusDetails: { errors: [], warnings: [] } });
    if (key === "DELETE /submissions/200") return json(undefined, 204);
    throw new Error(`unexpected ${key}`);
  };
  return { fetch, calls };
}

const noZip = (msix, zipPath) => writeFileSync(zipPath, "zip");
const base = { env: ENV, msix: "/x/wasfun.app_0.3.18_x64.msix", version: "0.3.18", zip: noZip, sleep: async () => {}, log: () => {} };

describe("storeCredentials", () => {
  test("none, partial and complete", () => {
    expect(storeCredentials({}).state).toBe("none");
    expect(storeCredentials({ MS_STORE_APP_ID: "9N", MS_STORE_TENANT_ID: " " })).toMatchObject({
      state: "partial",
      missing: ["MS_STORE_TENANT_ID", "MS_STORE_CLIENT_ID", "MS_STORE_CLIENT_SECRET"],
    });
    expect(storeCredentials(ENV)).toMatchObject({ state: "complete", appId: "9NAPPID" });
  });
});

describe("planSubmission", () => {
  test("old packages are deleted, the new one is added, release notes are emptied", () => {
    const before = {
      applicationPackages: [{ id: "1", fileName: "old.msix", fileStatus: "Uploaded" }],
      listings: { "en-us": { baseListing: { releaseNotes: "First Microsoft Store release.", title: "wasfun.app" } }, "zh-tw": { baseListing: { releaseNotes: "第一個" } } },
    };
    const after = planSubmission(before, { fileName: "new.msix" });
    expect(after.applicationPackages).toEqual([
      { id: "1", fileName: "old.msix", fileStatus: "PendingDelete" },
      { fileName: "new.msix", fileStatus: "PendingUpload", minimumDirectXVersion: "None", minimumSystemRam: "None" },
    ]);
    expect(after.listings["en-us"].baseListing).toEqual({ releaseNotes: "", title: "wasfun.app" });
    expect(after.listings["zh-tw"].baseListing.releaseNotes).toBe("");
    expect(before.applicationPackages[0].fileStatus).toBe("Uploaded");
  });
});

test("planSubmission never sends pricing (Pricing Version 2) and keeps the other fields", () => {
  const created = {
    pricing: { trialPeriod: "NoFreeTrial", marketSpecificPricings: {}, sales: [], priceId: "NotAvailable" },
    targetPublishMode: "Immediate",
    notesForCertification: "The overlay only appears while League of Legends runs.",
    applicationPackages: [],
  };
  const after = planSubmission(created, { fileName: "new.msix" });
  expect(after).not.toHaveProperty("pricing");
  expect(after.targetPublishMode).toBe("Immediate");
  expect(after.notesForCertification).toBe(created.notesForCertification);
  expect(created.pricing.priceId).toBe("NotAvailable");
});

test("describeStatus lists error codes", () => {
  expect(describeStatus({ status: "CommitFailed", statusDetails: { errors: [{ code: "InvalidParameterValue", details: "bad" }] } })).toBe(
    "CommitFailed (InvalidParameterValue: bad)",
  );
});

describe("runStoreSubmit", () => {
  test("no credentials: skipped, no network", async () => {
    const store = fakeStore();
    const lines = [];
    expect(await runStoreSubmit({ ...base, env: {}, fetch: store.fetch, log: (line) => lines.push(line) })).toEqual({ result: "skipped" });
    expect(store.calls).toHaveLength(0);
    expect(lines.join("\n")).toContain("::notice");
  });

  test("partial credentials fail", async () => {
    await expect(runStoreSubmit({ ...base, env: { MS_STORE_APP_ID: "9N" }, fetch: fakeStore().fetch })).rejects.toThrow(/MS_STORE_TENANT_ID/);
  });

  test("--check only reads", async () => {
    const store = fakeStore();
    expect(await runStoreSubmit({ ...base, check: true, msix: undefined, version: undefined, fetch: store.fetch })).toEqual({
      result: "checked",
      published: "100",
      pending: null,
    });
    expect(store.calls.map((call) => call.init.method ?? "GET")).toEqual(["POST", "GET"]);
    expect(String(store.calls[0].init.body)).toContain("resource=https%3A%2F%2Fmanage.devcenter.microsoft.com");
  });

  test("submits: create, update, upload, commit, poll", async () => {
    const store = fakeStore({ statuses: ["CommitStarted", "PreProcessing"] });
    const lines = [];
    expect(await runStoreSubmit({ ...base, fetch: store.fetch, log: (line) => lines.push(line) })).toEqual({
      result: "submitted",
      id: "200",
      status: "PreProcessing",
    });
    const put = store.calls.find((call) => call.init.method === "PUT" && call.url.endsWith("/submissions/200"));
    const body = JSON.parse(put.init.body);
    expect(body.applicationPackages.map((pkg) => [pkg.fileName, pkg.fileStatus])).toEqual([
      ["wasfun.app_0.3.17_x64.msix", "PendingDelete"],
      ["wasfun.app_0.3.18_x64.msix", "PendingUpload"],
    ]);
    expect(body.listings["en-us"].baseListing.releaseNotes).toBe("");
    const upload = store.calls.find((call) => call.url.startsWith("https://blob.example/"));
    expect(upload.url).toBe("https://blob.example/ingestion/x?sv=1&sig=ab%2Bcd%3D");
    expect(upload.init.headers["x-ms-blob-type"]).toBe("BlockBlob");
    const order = store.calls.map((call) => `${call.init.method ?? "GET"} ${call.url.split("/").slice(-2).join("/")}`);
    expect(order.indexOf("POST 200/commit")).toBeGreaterThan(order.findIndex((entry) => entry.startsWith("PUT ingestion")));
    expect(lines.join("\n")).not.toContain("sig=");
    expect(lines.join("\n")).not.toContain("tok");
  });

  test("an open submission is left alone", async () => {
    const store = fakeStore({ app: { pendingApplicationSubmission: { id: "150" } }, statuses: ["Certification"] });
    expect(await runStoreSubmit({ ...base, fetch: store.fetch })).toEqual({ result: "busy", pending: "150" });
    expect(store.calls.some((call) => call.init.method === "DELETE" || call.url.endsWith("/submissions"))).toBe(false);
  });

  test("the version already published: nothing to submit", async () => {
    const store = fakeStore();
    expect(await runStoreSubmit({ ...base, version: "0.3.17", fetch: store.fetch })).toEqual({ result: "already" });
    expect(store.calls.some((call) => call.init.method === "POST" && call.url.endsWith("/submissions"))).toBe(false);
  });

  test("no published submission yet fails with the reason", async () => {
    const store = fakeStore({ app: { lastPublishedApplicationSubmission: null } });
    await expect(runStoreSubmit({ ...base, fetch: store.fetch })).rejects.toThrow(/first Store submission/);
  });

  test("a failed upload deletes this run's own draft", async () => {
    const store = fakeStore();
    const failingUpload = async (url, init) => (url.startsWith("https://blob.example/") ? json(undefined, 403) : store.fetch(url, init));
    await expect(runStoreSubmit({ ...base, fetch: failingUpload })).rejects.toThrow(/upload failed: HTTP 403/);
    expect(store.calls.some((call) => call.init.method === "DELETE" && call.url.endsWith("/submissions/200"))).toBe(true);
    expect(store.calls.some((call) => call.url.endsWith("/commit"))).toBe(false);
  });

  test("CommitFailed fails with the error codes and keeps the submission", async () => {
    const store = fakeStore({ statuses: ["CommitFailed"] });
    await expect(runStoreSubmit({ ...base, fetch: store.fetch })).rejects.toThrow(/200 for 0.3.18.0: CommitFailed/);
    expect(store.calls.some((call) => call.init.method === "DELETE")).toBe(false);
  });
});
