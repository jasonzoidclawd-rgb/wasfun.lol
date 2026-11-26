// Vercel.create_project: Create a new project in the selected team. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateProjectInput = {
  requestBody?: {
    buildCommand?: string | null;
    commandForIgnoringBuildStep?: string | null;
    devCommand?: string | null;
    /** Opt-in to skip deployments when there are no changes to the root directory and its dependencies */
    enableAffectedProjectsDeployments?: boolean;
    enablePreviewFeedback?: boolean | null;
    enableProductionFeedback?: boolean | null;
    /** Collection of ENV Variables the Project will use */
    environmentVariables?: Array<{
        /** If defined, the git branch of the environment variable (must have target=preview) */
        gitBranch?: string;
        /** Name of the ENV variable */
        key: string;
        /** Deployment Target or Targets in which the ENV variable will be used */
        target: "production" | "preview" | "development" | Array<"production" | "preview" | "development">;
        /** Type of the ENV variable */
        type?: "system" | "encrypted" | "plain" | "sensitive";
        /** Value for the ENV variable */
        value: string;
      }>;
    /** The framework that is being used for this project. */
    framework?: null | "container" | "blitzjs" | "nextjs" | "gatsby" | "remix" | "react-router" | "astro" | "hexo" | "eleventy" | "docusaurus-2" | "docusaurus" | "preact" | "solidstart-1" | "solidstart" | "dojo" | "ember" | "vue" | "scully" | "ionic-angular" | "angular" | "polymer" | "svelte" | "sveltekit" | "sveltekit-1" | "ionic-react" | "create-react-app" | "gridsome" | "umijs" | "sapper" | "saber" | "stencil" | "nuxtjs" | "redwoodjs" | "hugo" | "jekyll" | "brunch" | "middleman" | "zola" | "hydrogen" | "vite" | "tanstack-start" | "tanstack-start-lovable" | "vitepress" | "vuepress" | "parcel" | "fastapi" | "flask" | "fasthtml" | "django" | "ash" | "factory-eve" | "eve" | "sanity" | "sanity-v2" | "storybook" | "nitro" | "hono" | "express" | "h3" | "koa" | "nestjs" | "elysia" | "fastify" | "xmcp" | "python" | "ruby" | "rust" | "axum" | "actix-web" | "bun" | "node" | "go" | "services" | "mastra";
    /** The Git Repository that will be connected to the project. */
    gitRepository?: {
      /** The name of the git repository. */
      repo: string;
      /** The Git Provider of the repository */
      type: "github" | "github-limited" | "gitlab" | "bitbucket" | "vercel" | "cursor-origin";
    };
    installCommand?: string | null;
    /** The desired name for the project */
    name: string;
    /** OpenID Connect JSON Web Token generation configuration. */
    oidcTokenConfig?: {
      /** Whether or not to generate OpenID Connect JSON Web Tokens. */
      enabled?: boolean;
      /** team: `https://oidc.vercel.com/[team_slug]` global: `https://oidc.vercel.com` */
      issuerMode?: "team" | "global";
    };
    outputDirectory?: string | null;
    previewDeploymentSuffix?: string | null;
    previewDeploymentsDisabled?: boolean | null;
    publicSource?: boolean | null;
    /** Specifies resource override configuration for the project */
    resourceConfig?: {
      buildMachineElasticLastUpdated?: number;
      buildMachineElasticReason?: "oom-failure" | "enospc-failure" | "build-timeout-failure" | "basic-floor" | "high-peak-memory" | "sustained-high-cpu" | "high-peak-disk" | "long-build-duration" | "short-build-duration" | "enterprise-floor";
      buildMachineElasticTransition?: {
        algorithmVersion: string;
        at: number;
        direction: "upgrade" | "downgrade";
      };
      buildMachineSelection?: "elastic" | "fixed";
      buildMachineType?: "basic" | "enhanced" | "turbo" | "standard" | "elastic";
      buildQueue?: {
        configuration?: "SKIP_NAMESPACE_QUEUE" | "WAIT_FOR_NAMESPACE_QUEUE";
      };
      elasticConcurrencyEnabled?: boolean;
      enableFunctionsBeta?: boolean;
      fluid?: boolean;
      functionDefaultMemoryType?: "standard_legacy" | "standard" | "performance" | "performance_xl";
      /** The regions to deploy Vercel Functions to for this project */
      functionDefaultRegions?: Array<string>;
      functionDefaultTimeout?: number;
      /** Specifies whether Zero Config Failover is enabled for this project. */
      functionZeroConfigFailover?: boolean;
      isNSNBDisabled?: boolean;
    };
    rootDirectory?: string | null;
    /** Specifies the default region and failover regions for sandboxes created in the project */
    sandbox?: {
      /** The regions sandboxes in this project fall back to when they cannot be created in `region`. */
      failoverRegions?: Array<"iad1" | "sfo1" | "cle1" | "cdg1" | "fra1" | "arn1" | "sin1" | "pdx1" | "lhr1" | "icn1" | "bom1" | "cpt1" | "dub1" | "gru1" | "hkg1" | "syd1" | "yul1" | "hnd1" | "kix1">;
      /** The Vercel region sandboxes in this project are created in by default. */
      region?: "iad1" | "sfo1" | "cle1" | "cdg1" | "fra1" | "arn1" | "sin1" | "pdx1" | "lhr1" | "icn1" | "bom1" | "cpt1" | "dub1" | "gru1" | "hkg1" | "syd1" | "yul1" | "hnd1" | "kix1";
    };
    serverlessFunctionRegion?: string | null;
    /** Specifies whether Zero Config Failover is enabled for this project. */
    serverlessFunctionZeroConfigFailover?: boolean;
    /** Opts-out of the message prompting a CLI user to connect a Git repository in `vercel link`. */
    skipGitConnectDuringLink?: boolean;
    ssoProtection?: {
        deploymentType: "all" | "preview" | "prod_deployment_urls_and_all_previews" | "all_except_custom_domains";
      } | null;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createProject(input: CreateProjectInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_project", input);
}
