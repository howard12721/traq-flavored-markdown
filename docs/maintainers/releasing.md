# Releasing npm packages and Go modules

This is a maintainer runbook. It records the operational steps for publishing;
it is not required reading for ordinary contributions.

## Release policy

The six public npm packages and five Go modules are released together at one
shared version:

| npm package                                 | Package directory             |
| ------------------------------------------- | ----------------------------- |
| `@traq-flavored-markdown/core`              | `packages/core`               |
| `@traq-flavored-markdown/plugin-commonmark` | `packages/plugins/commonmark` |
| `@traq-flavored-markdown/plugin-extensions` | `packages/plugins/extensions` |
| `@traq-flavored-markdown/plugin-traq`       | `packages/plugins/traq`       |
| `@traq-flavored-markdown/sdk`               | `packages/sdk`                |
| `@traq-flavored-markdown/vue-editor`        | `packages/vue-editor`         |

| Go module directory              | Tag                                         |
| -------------------------------- | ------------------------------------------- |
| `packages/core/go`               | `packages/core/go/v<version>`               |
| `packages/plugins/commonmark/go` | `packages/plugins/commonmark/go/v<version>` |
| `packages/plugins/extensions/go` | `packages/plugins/extensions/go/v<version>` |
| `packages/plugins/traq/go`       | `packages/plugins/traq/go/v<version>`       |
| `packages/sdk/go`                | `packages/sdk/go/v<version>`                |

The root workspace and `tools` workspaces remain private. Internal peer
dependencies and Go module requirements use the exact shared version. The Go
example is not published as a module. A release does not update external
dependencies, tooling, or Rust crate versions.

Release versions are `<version>`. The npm release tag is `v<version>`; each Go
module uses its directory prefix, such as `packages/sdk/go/v<version>`. All six
tags point to the same release commit. The workflow synchronizes npm manifests,
`bun.lock`, Go requirements and sums, and `go.work` in its isolated runner. The
SDK Go module includes its matching Wasm as `parser.wasm`. After validating
release metadata and building the artifacts, the workflow commits release
metadata, publishes npm packages, pushes all tags, and creates the GitHub
Release.
The first synchronized Go release is v0.1.4; earlier npm tags have no Go module
tags. Go v2 and later require `/v2` module paths, so the workflow rejects a
version beyond v1 until those paths are migrated.

## Prepare and validate

All phases consume the same release plan: npm packages in dependency order,
Go module tags, generated output paths, changed release files, artifacts, and the
source revision. In the workflow, `RELEASE_SOURCE_SHA` keeps that revision stable
through the release metadata commit.
The plan is derived from the workspace descriptor, manifests, and managed output
index. The version parser is shared by npm, Go, and external consumer checks;
stable releases use the `latest` dist-tag and prereleases use `next`.

`--plan` and `--files` inspect local inputs. `--inspect` also reads the npm
registry and remote Git tags without changing them. Local use is optional and
helps investigate a failed workflow.

```sh
bun run release -- v0.1.8 --plan
bun run release -- v0.1.8 --prepare
bun run release -- v0.1.8 --check
bun run release -- v0.1.8 --dry-run
bun run release -- v0.1.8 --inspect
```

`--prepare` updates npm versions and internal peers, `bun.lock`, all internal
Go requirements including the example, and `go.work` replacements. It does not
commit, tag, or publish. The lower-level `scripts/release-go.ts` commands remain
available for isolated module diagnostics. `bun run check` verifies generated
sources, semantic contract identity, source provenance, matching Wasm bytes,
and a temporary Go consumer with `GOWORK=off`.

## Normal release

From the Actions page, run `Release npm and Go packages` on the default branch.
Select whether to increment `patch`, `minor`, or `major`, then turn off `dry_run`.
Do not run a local build, dry run, `--prepare`, or create a tag.

CI runs the full checks on pull requests and default-branch pushes. The release
workflow pins the triggering SHA and requires its latest default-branch push CI
run to have completed successfully. The verified SHA and CI URL appear in the
workflow summary.

The workflow checks out that pinned source revision, calculates the next stable
SemVer version from its root `package.json`, synchronizes and validates npm and
Go release metadata, and runs `bun run build` to produce the npm distributions
and bundled Go Wasm. It commits the synchronized manifests,
`bun.lock`, `go.work`, Go sums, and tracked Go Wasm to the default branch with
the message `chore(release): <version>`. It publishes the npm workspaces in
dependency order derived from their manifests, then publishes
the npm release tag and five Go module tags for that commit. The workflow
then creates a GitHub Release with generated notes. These increment options
produce stable npm releases using the `latest` dist-tag. The global
`package-publish` concurrency group serializes queued releases.

The workflow uses GitHub Actions OIDC and only accepts manual dispatch from the
default branch. A dry run synchronizes and validates metadata, builds the same
artifacts, and packs the npm workspaces on its isolated runner without
committing, tagging, publishing, or creating a GitHub Release.

## Release commit permissions

The workflow verifies CI on the source commit before it generates a new
metadata commit. Only the step that pushes this new commit to `main` uses
the repository's write-enabled deploy key.

- Limit the `release` GitHub environment to the `main` branch and store the
  private key in its `RELEASE_DEPLOY_KEY` secret.
- Register the matching public key under **Settings → Deploy keys** with write
  access. The workflow pins GitHub's Ed25519 host key from the
  [GitHub metadata API](https://api.github.com/meta).
- Allow **Deploy keys** to always bypass the **Main required checks** ruleset.
  This applies to every write-enabled deploy key in the repository. Keep
  deletion and force-push protection in **Main** with an empty bypass list.

The workflow uses `GITHUB_TOKEN` for tags and the GitHub Release, and a
short-lived OIDC identity for npm publishing.

## Trusted publishing

For a new npm name, including a renamed package, first publish under that name
using an npm maintainer account with permission to publish to the scope.
See [publishing scoped public packages](https://docs.npmjs.com/creating-and-publishing-scoped-public-packages/).

Configure a GitHub Actions trusted publisher in the npm settings of each
existing package:

- Organization or user: `traPtitech`
- Repository: `traq-flavored-markdown`
- Workflow filename: `release.yml`
- Environment: `release`
- Allowed action: enable direct `npm publish`; otherwise a new configuration only
  permits staged publishing

Set up the trusted publisher when a workflow release is ready. Complete its
first successful publish within two days to validate the configuration.

## Recover from a partial publication

Run `Release npm and Go packages` on the default branch and enter the full SHA
of the existing `chore(release): <version>` commit in `resume_commit`.
The workflow uses the version from that commit. Its parent must have passed
default-branch push CI, and rebuilding from that parent must reproduce the
release commit's tree. The workflow resumes publication from the existing
release commit. Leave `dry_run` enabled to validate and pack the release, then
turn it off to publish.

To inspect or recover a release locally, check out the exact release commit,
verify the artifacts with `bun run check`, and inspect the remote state before
resuming:

```sh
bun run release -- v0.1.8 --inspect
bun run release -- v0.1.8 --resume
```

`--resume` checks every npm version and release tag, skips completed actions,
and publishes only missing packages and tags. A remote tag pointing to a
different commit fails before any publishing begins. A local tag left by a
failed push is reused only when it already points to the release commit.
`--publish` performs the npm portion alone.
The CLI prints or performs the computed plan; it never moves an existing tag.

The workflow creates the GitHub Release after publication. For a local
recovery, create the GitHub Release if needed. To verify that a fresh Go
consumer can fetch and use the published SDK, run
`bun run scripts/checks/go-consumer.ts v0.1.8 --remote`.
If the published content needs correction, prepare a new version.

For npm's current settings, see its
[trusted-publishing guide](https://docs.npmjs.com/trusted-publishers/) and
[`npm trust` reference](https://docs.npmjs.com/cli/v11/commands/npm-trust/).
