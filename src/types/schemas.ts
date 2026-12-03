import { z } from 'zod';

/**
 * Base options schema that all commands inherit from
 */
export const baseOptionsSchema = z.object({
  verbose: z.boolean().optional(),
  config: z.string().optional(),
  color: z.boolean().optional(),
  banner: z.boolean().optional(),
});

/**
 * Init command options schema
 */
export const initOptionsSchema = baseOptionsSchema.extend({
  force: z.boolean().optional(),
  skipInstall: z.boolean().optional(),
  skill: z.boolean().optional(),
  pnpm: z.boolean().optional(),
  yarn: z.boolean().optional(),
});

/**
 * Git push command options schema
 */
export const gitPushOptionsSchema = baseOptionsSchema.extend({
  dryRun: z.boolean().optional(),
  remote: z.string().optional(),
  branch: z.string().optional(),
  passthrough: z.array(z.string()).default([]),
  allowMain: z.boolean().optional(),
  /** Deprecated alias for allowMain. */
  forceMain: z.boolean().optional(),
  onReject: z.enum(['pull-rebase', 'force', 'cancel']).optional(),
});

/**
 * Git pull command options schema
 */
export const gitPullOptionsSchema = baseOptionsSchema.extend({
  rebase: z.boolean().optional(),
});

/**
 * Git branch command options schema
 */
export const gitBranchOptionsSchema = baseOptionsSchema.extend({
  dryRun: z.boolean().optional(),
  force: z.boolean().optional(),
});

/**
 * Valid conventional commit types
 */
export const COMMIT_TYPES = [
  'feat',
  'fix',
  'docs',
  'style',
  'refactor',
  'perf',
  'test',
  'build',
  'ci',
  'chore',
  'revert',
] as const;

export const commitTypeSchema = z.enum(COMMIT_TYPES, {
  message: `Type must be one of: ${COMMIT_TYPES.join(', ')}`,
});

/**
 * Commit scope schema
 * Must be lowercase with hyphens allowed
 */
export const commitScopeSchema = z
  .string()
  .min(1, 'Scope cannot be empty')
  .regex(/^[a-z][a-z0-9-]*$/, 'Scope must be lowercase and alphanumeric with hyphens')
  .optional();

/**
 * Commit message description schema
 * Subject line should be concise
 */
export const commitMessageSchema = z
  .string()
  .min(1, 'Commit message cannot be empty')
  .max(100, 'Commit message too long (max 100 characters)');

/**
 * Git commit command options schema
 */
export const gitCommitOptionsSchema = baseOptionsSchema.extend({
  type: commitTypeSchema.optional(),
  scope: commitScopeSchema,
  message: commitMessageSchema.optional(),
  body: z.string().optional(),
  breaking: z.boolean().optional(),
  all: z.boolean().optional(),
  ai: z.boolean().optional(),
  // Commander maps `-n`/`--no-verify` to `verify: false`.
  verify: z.boolean().optional(),
});

/**
 * Valid actions when remote branch is deleted in git pull
 */
export const deletedBranchActionSchema = z.enum(
  ['switch_main_delete', 'switch_main_keep', 'set_upstream', 'cancel'],
  {
    message: 'Must be one of: switch_main_delete, switch_main_keep, set_upstream, cancel',
  }
);

/**
 * Update command options schema
 */
export const updateOptionsSchema = baseOptionsSchema.extend({
  checkOnly: z.boolean().optional(),
  force: z.boolean().optional(),
});

/**
 * Config key argument schema
 * Supports dot notation for nested properties
 */
export const configKeySchema = z
  .string()
  .min(1, 'Configuration key cannot be empty')
  .regex(/^[a-zA-Z0-9._-]+$/, 'Invalid configuration key format');

/**
 * Config value schema
 * Can be string, number, or boolean
 */
export const configValueSchema = z.union([
  z.string().min(1, 'Configuration value cannot be empty'),
  z.number(),
  z.boolean(),
]);

/**
 * Valid banner values
 */
export const bannerValueSchema = z.enum(['full', 'compact', 'none'], {
  message: 'Banner must be one of: full, compact, none',
});

/**
 * Valid theme values
 */
export const themeValueSchema = z.enum(['dark', 'light', 'auto'], {
  message: 'Theme must be one of: dark, light, auto',
});

/**
 * Valid shell types
 */
export const shellTypeSchema = z.enum(['zsh', 'bash', 'fish'], {
  message: 'Shell type must be one of: zsh, bash, fish',
});

/**
 * AI API key schema
 * Validates Anthropic API key format
 */
export const aiApiKeySchema = z
  .string()
  .min(1, 'API key cannot be empty')
  .regex(/^sk-ant-/, 'API key must start with sk-ant-');

/**
 * Valid AI model values
 */
export const aiModelSchema = z
  .string()
  .regex(
    /^claude-/,
    'Model must be a valid Claude model identifier (e.g., claude-haiku-4-5-20251001)'
  );

/**
 * Alias setup options schema
 */
export const aliasSetupOptionsSchema = baseOptionsSchema.extend({
  force: z.boolean().optional(),
  enable: z.boolean().optional(),
  disable: z.boolean().optional(),
  pnpm: z.boolean().optional(),
  yarn: z.boolean().optional(),
});

/**
 * Agent init command options schema
 */
export const agentInitOptionsSchema = baseOptionsSchema.extend({
  project: z.string().min(1, 'Project name cannot be empty').optional(),
  force: z.boolean().optional(),
});

/**
 * Agent context add command options schema
 */
export const agentContextAddOptionsSchema = baseOptionsSchema.extend({
  tag: z.array(z.string().min(1, 'Tag cannot be empty')).optional(),
  priority: z
    .enum(['low', 'medium', 'high', 'critical'], {
      message: 'Priority must be one of: low, medium, high, critical',
    })
    .optional(),
});

/**
 * Agent context list command options schema
 */
export const agentContextListOptionsSchema = baseOptionsSchema.extend({
  tag: z.string().min(1, 'Tag cannot be empty').optional(),
  priority: z
    .enum(['low', 'medium', 'high', 'critical'], {
      message: 'Priority must be one of: low, medium, high, critical',
    })
    .optional(),
});

/**
 * Agent context remove command argument schema
 */
export const contextIdSchema = z
  .string()
  .min(1, 'Context ID cannot be empty')
  .regex(/^[a-zA-Z0-9_-]+$/, 'Invalid context ID format');

/**
 * Agent context content schema
 */
export const contextContentSchema = z
  .string()
  .min(1, 'Context content cannot be empty')
  .max(5000, 'Context content too long (max 5000 characters)');

/**
 * Type exports for use in commands
 */
export type BaseOptions = z.infer<typeof baseOptionsSchema>;
export type InitOptions = z.infer<typeof initOptionsSchema>;
export type GitPushOptions = z.infer<typeof gitPushOptionsSchema>;
export type GitPullOptions = z.infer<typeof gitPullOptionsSchema>;
export type GitBranchOptions = z.infer<typeof gitBranchOptionsSchema>;
export type GitCommitOptions = z.infer<typeof gitCommitOptionsSchema>;
export type CommitType = z.infer<typeof commitTypeSchema>;
export type UpdateOptions = z.infer<typeof updateOptionsSchema>;
export type ConfigKey = z.infer<typeof configKeySchema>;
export type ConfigValue = z.infer<typeof configValueSchema>;
export type BannerValue = z.infer<typeof bannerValueSchema>;
export type ThemeValue = z.infer<typeof themeValueSchema>;
export type ShellType = z.infer<typeof shellTypeSchema>;
export type AliasSetupOptions = z.infer<typeof aliasSetupOptionsSchema>;
export type DeletedBranchAction = z.infer<typeof deletedBranchActionSchema>;
export type AgentInitOptions = z.infer<typeof agentInitOptionsSchema>;
export type AgentContextAddOptions = z.infer<typeof agentContextAddOptionsSchema>;
export type AgentContextListOptions = z.infer<typeof agentContextListOptionsSchema>;
export type ContextId = z.infer<typeof contextIdSchema>;
export type ContextContent = z.infer<typeof contextContentSchema>;
export type AiApiKey = z.infer<typeof aiApiKeySchema>;
export type AiModel = z.infer<typeof aiModelSchema>;

/**
 * GitHub PR create command options schema
 */
export const ghPrCreateOptionsSchema = baseOptionsSchema.extend({
  title: z.string().min(1, 'PR title cannot be empty').optional(),
  body: z.string().optional(),
  bodyFile: z.string().min(1, 'Body file path cannot be empty').optional(),
  useTemplate: z.boolean().optional(),
  head: z
    .string()
    .min(1, 'Head branch cannot be empty')
    .regex(/^[a-zA-Z0-9/._:-]+$/, 'Invalid head branch format')
    .optional(),
  base: z
    .string()
    .min(1, 'Base branch cannot be empty')
    .regex(/^[a-zA-Z0-9/._-]+$/, 'Invalid branch name format')
    .optional(),
  draft: z.boolean().optional(),
  reviewer: z.array(z.string().min(1, 'Reviewer cannot be empty')).optional(),
  label: z.array(z.string().min(1, 'Label cannot be empty')).optional(),
  web: z.boolean().optional(),
});

export type GhPrCreateOptions = z.infer<typeof ghPrCreateOptionsSchema>;

/**
 * GitHub PR merge command options schema
 */
export const ghPrMergeOptionsSchema = baseOptionsSchema.extend({
  strategy: z.enum(['merge', 'squash', 'rebase']).optional(),
  auto: z.boolean().optional(),
  deleteRemoteBranch: z.boolean().optional(),
  head: z
    .string()
    .regex(/^[0-9a-f]{7,40}$/i, 'Head must be a commit SHA of 7 to 40 hex characters')
    .optional(),
});

export type GhPrMergeOptions = z.infer<typeof ghPrMergeOptionsSchema>;

/**
 * gh pr status command options schema
 */
export const ghPrStatusOptionsSchema = baseOptionsSchema.extend({
  wait: z.boolean().optional(),
  interval: z.coerce.number().int().min(1, 'Interval must be at least 1 second').default(15),
  timeout: z.coerce.number().int().min(1, 'Timeout must be at least 1 minute').default(30),
});

export type GhPrStatusOptions = z.infer<typeof ghPrStatusOptionsSchema>;

/**
 * Profile name schema
 * Must be alphanumeric with hyphens and underscores
 */
export const profileNameSchema = z
  .string()
  .min(1, 'Profile name cannot be empty')
  .max(50, 'Profile name too long (max 50 characters)')
  .regex(
    /^[a-zA-Z][a-zA-Z0-9_-]*$/,
    'Profile name must start with a letter and contain only letters, numbers, hyphens, and underscores'
  );

/**
 * Profile create command options schema
 */
export const profileCreateOptionsSchema = baseOptionsSchema.extend({
  from: z.string().optional(),
});

/**
 * Profile export command options schema
 */
export const profileExportOptionsSchema = baseOptionsSchema.extend({
  output: z.string().optional(),
});

/**
 * Profile import command options schema
 */
export const profileImportOptionsSchema = baseOptionsSchema.extend({
  name: z.string().optional(),
});

export type ProfileName = z.infer<typeof profileNameSchema>;
export type ProfileCreateOptions = z.infer<typeof profileCreateOptionsSchema>;
export type ProfileExportOptions = z.infer<typeof profileExportOptionsSchema>;
export type ProfileImportOptions = z.infer<typeof profileImportOptionsSchema>;
