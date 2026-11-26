// Vercel.create_deployment: Create a Vercel deployment from source files or an existing project Git connection. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateDeploymentInput = {
  /** Forces a new deployment even if there is a previous similar deployment. */
  forceNew?: "0" | "1";
  requestBody: {
    /** Selects a custom build machine for this deployment without changing project settings. */
    buildMachine?: "turbo";
    /** The slug or ID of a custom environment to deploy to, overriding the default target environment. */
    customEnvironmentSlugOrId?: string;
    /** The ID of an existing deployment to redeploy. */
    deploymentId?: string;
    /** The files to include in the deployment. */
    files?: Array<{
          /** The file content, it could be either a `base64` (useful for images, etc.) of the files or the plain content for source code */
          data: string;
          /** The file content encoding, it could be either a base64 (useful for images, etc.) of the files or the plain text for source code. */
          encoding?: "base64" | "utf-8";
          /** The file name including the whole path */
          file: string;
        } | {
          /** The file path relative to the project root */
          file: string;
          /** The file contents hashed with SHA1, used to check the integrity */
          sha?: string;
          /** The file size in bytes */
          size?: number;
        }>;
    /** Populates initial git metadata for different git providers. */
    gitMetadata?: {
      /** True if process.env.CI was set when deploying */
      ci?: boolean;
      /** The username used for the Git Provider (e.g. */
      ciGitProviderUsername?: string;
      /** The visibility of the Git repository if their CI (e.g. */
      ciGitRepoVisibility?: string;
      /** The type of CI system used */
      ciType?: string;
      /** The email of the author of the commit */
      commitAuthorEmail?: string;
      /** The name of the author of the commit */
      commitAuthorName?: string;
      /** The commit message */
      commitMessage?: string;
      /** The branch on which the commit was made */
      commitRef?: string;
      /** The hash of the commit */
      commitSha?: string;
      /** Whether or not there have been modifications to the working tree since the latest commit */
      dirty?: boolean;
      /** The git repository's remote origin url */
      remoteUrl?: string;
      /** Path of the deployed directory relative to the detected git repository root. */
      rootDirectory?: string;
    };
    /** Defines the Git Repository source to be deployed. */
    gitSource?: {
        /** The stable Vercel Git repository ID. */
        repoId: string;
        sha: string;
        type: "vercel";
      } | {
        ref: string;
        repoId: number | string;
        sha?: string;
        type: "github";
      } | {
        org: string;
        ref: string;
        repo: string;
        sha?: string;
        type: "github";
      } | {
        ref: string;
        repoId: number | string;
        sha?: string;
        type: "github-limited";
      } | {
        org: string;
        ref: string;
        repo: string;
        sha?: string;
        type: "github-limited";
      } | {
        projectId: number | string;
        ref: string;
        sha?: string;
        type: "gitlab";
      } | {
        ref: string;
        repoUuid: string;
        sha?: string;
        type: "bitbucket";
        workspaceUuid?: string;
      } | {
        owner: string;
        ref: string;
        sha?: string;
        slug: string;
        type: "bitbucket";
      } | {
        /** The Origin workspace slug. */
        owner?: string;
        /** The branch or Git reference to deploy. */
        ref: string;
        /** The Origin repository name. */
        repo?: string;
        /** The stable Origin repository ID. */
        repoId: string;
        /** The commit SHA to deploy. */
        sha?: string;
        type: "cursor-origin";
      };
    /** An object containing the deployment's metadata. */
    meta?: Record<string, string>;
    monorepoManager?: string | null;
    /** A string with the project name used in the deployment URL */
    name: string;
    /** The target project identifier in which the deployment will be created. */
    project?: string;
    /** Project settings that will be applied to the deployment. */
    projectSettings?: {
      buildCommand?: string | null;
      commandForIgnoringBuildStep?: string | null;
      devCommand?: string | null;
      framework?: null | "services" | "container" | "blitzjs" | "nextjs" | "gatsby" | "remix" | "react-router" | "astro" | "hexo" | "eleventy" | "docusaurus-2" | "docusaurus" | "preact" | "solidstart-1" | "solidstart" | "dojo" | "ember" | "vue" | "scully" | "ionic-angular" | "angular" | "polymer" | "svelte" | "sveltekit" | "sveltekit-1" | "ionic-react" | "create-react-app" | "gridsome" | "umijs" | "sapper" | "saber" | "stencil" | "nuxtjs" | "redwoodjs" | "hugo" | "jekyll" | "brunch" | "middleman" | "zola" | "hydrogen" | "vite" | "tanstack-start" | "tanstack-start-lovable" | "vitepress" | "vuepress" | "parcel" | "fastapi" | "flask" | "fasthtml" | "django" | "ash" | "factory-eve" | "eve" | "sanity" | "sanity-v2" | "storybook" | "nitro" | "hono" | "express" | "h3" | "koa" | "nestjs" | "elysia" | "fastify" | "xmcp" | "python" | "ruby" | "rust" | "axum" | "actix-web" | "bun" | "node" | "go" | "mastra" | null;
      installCommand?: string | null;
      /** Override the Node.js version that should be used for this deployment */
      nodeVersion?: "24.x" | "22.x" | "20.x" | "18.x" | "16.x" | "14.x" | "12.x" | "10.x" | "8.10.x";
      outputDirectory?: string | null;
      rootDirectory?: string | null;
      serverlessFunctionRegion?: string | null;
      /** Opts-out of the message prompting a CLI user to connect a Git repository in `vercel link`. */
      skipGitConnectDuringLink?: boolean;
      /** Indicates if there are source files outside of the root directory, typically used for monorepos */
      sourceFilesOutsideRootDirectory?: boolean;
    };
    /** Either not defined, `staging`, `production`, or a custom environment identifier. */
    target?: string;
    /** When `true` and `deploymentId` is passed in, the sha from the previous deployment's `gitSource` is removed forcing the latest commit to be used. */
    withLatestCommit?: boolean;
  };
  /** Set to `1` to skip framework auto-detection and proceed without confirmation. */
  skipAutoDetectionConfirmation?: "0" | "1";
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createDeployment(input: CreateDeploymentInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_deployment", input);
}
