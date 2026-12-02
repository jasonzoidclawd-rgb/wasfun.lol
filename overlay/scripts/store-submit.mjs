// Hands a release's MSIX to the Microsoft Store through the Store submission
// API (https://learn.microsoft.com/en-us/windows/uwp/monetize/manage-app-submissions):
// copy the last published submission, swap its package for the new one, upload
// the package in a ZIP to the submission's blob URL, commit. Certification and
// publishing then run in Partner Center as for a submission made by hand.
//
//   node scripts/store-submit.mjs --check
//   node scripts/store-submit.mjs --msix <wasfun.app_0.3.18_x64.msix> --version 0.3.18
//
// --check signs in and reads the app without writing anything.
//
// Credentials (docs/operations/microsoft-store.md, "Automatic submission"):
//   MS_STORE_TENANT_ID, MS_STORE_CLIENT_ID, MS_STORE_CLIENT_SECRET  the Entra app
//     linked to the Partner Center account (Manager role)
//   MS_STORE_APP_ID  the Store ID of wasfun.app (Partner Center → Product identity)
// None set: prints a notice and exits 0. Some set: exits 1.
//
// The API only works for an app with at least one completed submission, so the
// first Store submission stays manual. Never logs the token or the upload URL
// (its sig= is a credential).

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { storeVersion } from "./pack-msix.mjs";

export const CREDENTIAL_NAMES = ["MS_STORE_TENANT_ID", "MS_STORE_CLIENT_ID", "MS_STORE_CLIENT_SECRET", "MS_STORE_APP_ID"];
const API = "https://manage.devcenter.microsoft.com/v1.0/my";
const RESOURCE = "https://manage.devcenter.microsoft.com";

/** none: skip; partial: a setup mistake; complete: go. */
export function storeCredentials(env) {
  const missing = CREDENTIAL_NAMES.filter((name) => !String(env[name] ?? "").trim());
  if (missing.length === CREDENTIAL_NAMES.length) return { state: "none", missing };
  if (missing.length) return { state: "partial", missing };
  const [tenantId, clientId, clientSecret, appId] = CREDENTIAL_NAMES.map((name) => String(env[name]).trim());
  return { state: "complete", missing, tenantId, clientId, clientSecret, appId };
}

/**
 * The submission to PUT back: every old package marked for deletion, the new
 * one added, and each listing's release notes emptied, because a copied
 * submission would otherwise repeat the last version's "what's new" text.
 */
export function planSubmission(submission, { fileName }) {
  const next = structuredClone(submission);
  next.applicationPackages = [
    ...(next.applicationPackages ?? []).map((pkg) => ({ ...pkg, fileStatus: "PendingDelete" })),
    { fileName, fileStatus: "PendingUpload", minimumDirectXVersion: "None", minimumSystemRam: "None" },
  ];
  for (const listing of Object.values(next.listings ?? {})) {
    if (listing?.baseListing) listing.baseListing.releaseNotes = "";
  }
  // wasfun.app is on Pricing Version 2 (Partner Center shows "Review price per
  // market"): the API returns an unknown tier for pricing and only updates the
  // other modules, so pricing is never sent back; it stays as set by hand.
  delete next.pricing;
  return next;
}

/** Status details as one line: error codes and their text. */
export function describeStatus(status) {
  const details = status?.statusDetails ?? {};
  const issues = [...(details.errors ?? []), ...(details.warnings ?? [])]
    .map((issue) => `${issue.code ?? "?"}: ${issue.details ?? ""}`.trim())
    .join("; ");
  return issues ? `${status?.status} (${issues})` : String(status?.status);
}

const IN_FLIGHT = new Set(["CommitStarted"]);
const FAILED = new Set(["CommitFailed", "PreProcessingFailed", "CertificationFailed", "PublishFailed", "ReleaseFailed", "Canceled"]);

function zipPackage(msixPath, zipPath) {
  // Stored, not deflated: the MSIX is compressed already. Absolute path for the
  // Mini's shell hook.
  execFileSync("/usr/bin/zip", ["-q", "-0", "-j", zipPath, msixPath]);
}

/**
 * Runs the check or the submission. fetch, zip, sleep and log are injected so
 * tests never touch the network or a shell.
 */
export async function runStoreSubmit({
  env,
  check = false,
  msix,
  version,
  fetch = globalThis.fetch,
  zip = zipPackage,
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  log = console.log,
  pollMs = 30_000,
  pollLimit = 20,
}) {
  const creds = storeCredentials(env);
  if (creds.state === "none") {
    log(`::notice title=Microsoft Store::not submitted: ${CREDENTIAL_NAMES.join(", ")} are not set`);
    return { result: "skipped" };
  }
  if (creds.state === "partial") {
    throw new Error(`Microsoft Store credentials incomplete, missing ${creds.missing.join(", ")}`);
  }
  if (!check) {
    if (!msix || !version) throw new Error("--msix and --version are required unless --check");
  }

  const tokenResponse = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(creds.tenantId)}/oauth2/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded; charset=utf-8" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: creds.clientId,
      client_secret: creds.clientSecret,
      resource: RESOURCE,
    }).toString(),
  });
  if (!tokenResponse.ok) {
    throw new Error(`Microsoft Store sign-in failed: HTTP ${tokenResponse.status} ${(await tokenResponse.text()).slice(0, 500)}`);
  }
  const { access_token: token } = await tokenResponse.json();
  if (!token) throw new Error("Microsoft Store sign-in returned no access token");

  const app = `${API}/applications/${encodeURIComponent(creds.appId)}`;
  async function api(method, url, body) {
    const response = await fetch(url, {
      method,
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json; charset=utf-8" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
      const correlation = response.headers?.get?.("MS-CorrelationId") ?? "";
      throw new Error(`${method} ${url.replace(API, "")}: HTTP ${response.status}${correlation ? ` (MS-CorrelationId ${correlation})` : ""} ${(await response.text()).slice(0, 2000)}`);
    }
    const text = await response.text();
    return text ? JSON.parse(text) : {};
  }

  const application = await api("GET", app);
  const published = application.lastPublishedApplicationSubmission?.id;
  const pending = application.pendingApplicationSubmission?.id;

  if (check) {
    log(`Microsoft Store: signed in; app ${creds.appId} "${application.primaryName ?? "?"}"; ` +
      `last published submission ${published ?? "none"}; pending submission ${pending ?? "none"}`);
    if (!published) log("::warning title=Microsoft Store::no published submission yet: the first one has to be made by hand in Partner Center");
    return { result: "checked", published: published ?? null, pending: pending ?? null };
  }

  const wanted = storeVersion(version);
  const fileName = path.basename(msix);
  if (!published) {
    throw new Error("the app has no published submission; the first Store submission has to be made by hand in Partner Center");
  }
  if (pending) {
    // Possibly the owner's own draft, or the previous version still in
    // certification: never touched here.
    const status = await api("GET", `${app}/submissions/${encodeURIComponent(pending)}/status`);
    log(`::warning title=Microsoft Store::${version} not submitted: submission ${pending} is still open (${describeStatus(status)}). ` +
      "Finish or delete it in Partner Center, then run Store Submit for this version.");
    return { result: "busy", pending };
  }
  const last = await api("GET", `${app}/submissions/${encodeURIComponent(published)}`);
  if ((last.applicationPackages ?? []).some((pkg) => pkg.version === wanted)) {
    log(`Microsoft Store: ${wanted} is already the published package; nothing to submit`);
    return { result: "already" };
  }

  const created = await api("POST", `${app}/submissions`);
  const id = created.id;
  let committed = false;
  const work = mkdtempSync(path.join(tmpdir(), "store-submit-"));
  try {
    await api("PUT", `${app}/submissions/${encodeURIComponent(id)}`, planSubmission(created, { fileName }));

    const zipPath = path.join(work, "submission.zip");
    zip(msix, zipPath);
    // Microsoft's Java sample: encode "+" or the blob service reads it as a space.
    const upload = await fetch(created.fileUploadUrl.replace(/\+/g, "%2B"), {
      method: "PUT",
      headers: { "x-ms-blob-type": "BlockBlob" },
      body: readFileSync(zipPath),
    });
    if (!upload.ok) throw new Error(`package upload failed: HTTP ${upload.status}`);

    await api("POST", `${app}/submissions/${encodeURIComponent(id)}/commit`);
    committed = true;
  } catch (error) {
    if (!committed) {
      // The draft is this run's own; left behind it would block every later run.
      await api("DELETE", `${app}/submissions/${encodeURIComponent(id)}`).catch((cleanup) =>
        log(`::warning title=Microsoft Store::could not delete draft submission ${id}: ${cleanup.message}`));
    }
    throw error;
  } finally {
    rmSync(work, { recursive: true, force: true });
  }

  let status;
  for (let attempt = 0; attempt < pollLimit; attempt += 1) {
    status = await api("GET", `${app}/submissions/${encodeURIComponent(id)}/status`);
    if (!IN_FLIGHT.has(status.status)) break;
    await sleep(pollMs);
  }
  if (FAILED.has(status.status)) throw new Error(`submission ${id} for ${wanted}: ${describeStatus(status)}`);
  if (IN_FLIGHT.has(status.status)) {
    log(`::warning title=Microsoft Store::submission ${id} for ${wanted} is still committing; check Partner Center`);
  } else {
    log(`Microsoft Store: submission ${id} for ${wanted} committed, now ${describeStatus(status)}`);
  }
  return { result: "submitted", id, status: status.status };
}

function parseArgs(argv) {
  const args = { check: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--check") args.check = true;
    else if (argv[i] === "--msix") args.msix = argv[++i];
    else if (argv[i] === "--version") args.version = argv[++i];
    else throw new Error(`unknown argument ${argv[i]}`);
  }
  return args;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runStoreSubmit({ env: process.env, ...parseArgs(process.argv.slice(2)) }).catch((error) => {
    console.log(`::error title=Microsoft Store::${error.message}`);
    process.exitCode = 1;
  });
}
