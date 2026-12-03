import { Command } from '@commander-js/extra-typings';
import { validate } from '@/utils/validation.js';
import { ghPrCreateOptionsSchema } from '@/types/schemas.js';
import type { GhPrCreateOptions } from '@/types/schemas.js';
import { isFailure } from '@/core/errors/index.js';
import { runAction } from '@/utils/run-action.js';
import { executeGhPrCreate } from '@/commands/gh/pr/create/index.js';

export function createPrAliasCommand(): Command {
  const command = new Command('pr');

  command
    .description('Create a pull request (alias for gh pr create)')
    .option('-t, --title <title>', 'PR title')
    .option('-b, --body <body>', 'PR description')
    .option('-F, --body-file <path>', 'read the PR description from a file ("-" reads stdin)')
    .option(
      '--use-template',
      'post the repository PR template as the body under --yes or in non-interactive runs'
    )
    .option('-B, --base <branch>', 'base branch for the PR')
    .option('-H, --head <branch>', 'branch to open the PR from (default: the current branch)')
    .option('-d, --draft', 'create as draft PR')
    .option('-r, --reviewer <reviewers...>', 'request reviewers')
    .option('-l, --label <labels...>', 'add labels')
    .option('-w, --web', 'open PR in browser after creation')
    .addHelpText(
      'after',
      `
Examples:
  Interactive wizard:
    $ neo pr

  Fully-specified:
    $ neo pr --title "Add X" --body "..." --base main

  Agent-friendly (auto-fills title from commit + pushes first):
    $ neo pr --yes --json
`
    )
    .action(
      runAction(async (options: unknown) => {
        const validatedOptions: GhPrCreateOptions = validate(
          ghPrCreateOptionsSchema,
          options,
          'pr options'
        );

        const result = await executeGhPrCreate(validatedOptions);

        if (isFailure(result)) {
          throw result.error;
        }
      })
    );

  return command;
}
