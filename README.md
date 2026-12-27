<a href="https://github.com/AntelopeJS/dms"><img data-illustration src="./.github/readme/strip.svg" width="100%" alt="DMS MAILING: part of AntelopeJS DMS, the open-source back office. A glowing button reads Star AntelopeJS DMS."></a>

<div align="center">

# `@antelopejs/dms-mailing`

<a href="https://www.npmjs.com/package/@antelopejs/dms-mailing"><img alt="npm" src="https://img.shields.io/npm/v/@antelopejs/dms-mailing?style=for-the-badge&labelColor=000000&color=000000" data-illustration></a> <a href="./LICENSE"><img alt="License" src="https://img.shields.io/npm/l/@antelopejs/dms-mailing?style=for-the-badge&labelColor=000000&color=000000" data-illustration></a> <a href="https://discord.gg/g4pFt6eXqu"><img alt="Discord" src="https://img.shields.io/badge/Discord-18181B?logo=discord&style=for-the-badge&color=000000" data-illustration></a> <a href="https://dms.antelopejs.com/docs/modules/mailing"><img alt="Documentation" src="https://img.shields.io/badge/Docs-18181B?style=for-the-badge&color=000000" data-illustration></a> <a href="https://github.com/AntelopeJS/dms"><img data-illustration alt="Star AntelopeJS DMS" src="https://img.shields.io/github/stars/AntelopeJS/dms?label=Star%20AntelopeJS%20DMS&style=for-the-badge&labelColor=000000&color=000000&logo=github"></a>

**Design e-mail templates in a block editor, send them from your code, an automation or the dashboard, and track delivery.**

[Try it in the live demo](https://dms-demo.antelopejs.com/modules/mailing) · [Documentation](https://dms.antelopejs.com/docs/modules/mailing) · [All modules](https://github.com/AntelopeJS/dms#modules)

</div>

![The Mailing overview of the Helio demo: reach, engagement and list health for the last 30 days, the send volume chart and the items that need attention](./packages/dms-mailing/docs/images/captures/mailing-overview.webp)

## What it does

- Designs e-mail templates in a block editor, with typed variables, conditions, lists and live test data.
- Keeps edits in draft and publishes them as versions, in several locales.
- Sends a template by its slug from your code, an automation or the dashboard, through any `@antelopejs/interface-email` provider.
- Logs every send with the provider's timeline, and turns delivery, open and click events into an overview.
- Protects your sender reputation with a suppression list fed by hard bounces, spam complaints and unsubscriptions.

## Install

Run the AntelopeJS CLI from the root of a project that already loads `@antelopejs/dms`. Add an event store and an e-mail provider if the project has none:

```bash
ajs project modules add @antelopejs/dms-mailing
ajs project modules add @antelopejs/event-store-database
ajs project modules add @antelopejs/nodemailer
```

## Quick start

In development, send to a throwaway Ethereal inbox:

```ts fragment
// antelope.config.ts
nodemailer: {
  source: { type: "package", package: "@antelopejs/nodemailer", version: "~0.1.1" },
  config: { ethereal: true },
},
```

Restart the backend, then the frontend, and open **Modules › Mailing** (`/modules/mailing/overview`). On a workspace with no templates, create the **Order confirmation** template from the starter gallery and publish it. Its slug is `order-confirmed`. The **New template** dialog derives the slug from the name instead, so it gives `order-confirmation`. Check the slug before you send. Any module can then send it through [`@antelopejs/interface-dms-mailing`](./packages/interface-dms-mailing):

```ts fragment
import { SendTemplate } from "@antelopejs/interface-dms-mailing";

await SendTemplate("order-confirmed", {
  tenantId,
  to: "sofie@example.com",
  variables: {
    customer: { firstName: "Sofie" },
    order: {
      number: "#10482",
      total: { value: 4800, currency: "EUR" },
      lines: [{ name: "Linen shirt", total: { value: 4800, currency: "EUR" } }],
      url: "https://example.com/orders/10482",
    },
  },
});
```

## Compatibility

The [module README compatibility block](packages/dms-mailing/README.md#compatibility) lists the `@antelopejs/*` ranges the module supports. The module also needs:

- A DMS backend in a release that implements the `@antelopejs/interface-dms` range of that block.
- The `@antelopejs/dms-frontend` renderer in the range of `engines["@antelopejs/dms-frontend"]` in `packages/dms-mailing/frontend-vue/package.json`. The `ajs dms` CLI refuses to build the module with a renderer outside that range.
- A database module that enforces unique indexes, such as `@antelopejs/mongodb` or `@antelopejs/postgres`.
- An event store, which is an `@antelopejs/interface-event-store` implementation such as `@antelopejs/event-store-database`. The project does not start without one.
- An e-mail provider, which is an `@antelopejs/interface-email` implementation such as `@antelopejs/nodemailer`.

## Packages

| Package | Directory | Role |
| --- | --- | --- |
| [`@antelopejs/dms-mailing`](https://www.npmjs.com/package/@antelopejs/dms-mailing) | [`packages/dms-mailing`](./packages/dms-mailing) | The module: template library, block editor, send log and delivery metrics. |
| [`@antelopejs/interface-dms-mailing`](https://www.npmjs.com/package/@antelopejs/interface-dms-mailing) | [`packages/interface-dms-mailing`](./packages/interface-dms-mailing) | The interface other modules call: `SendTemplate`, `RecordEmailEvent`, `DeclareTemplate`, `DeclareTemplateCategory`, `DeclareSender`, `DeclareWebhookSecret` and `ImportSends`. |

## Documentation

- [Introduction and install](https://dms.antelopejs.com/docs/modules/mailing/introduction)
- [Configuration and settings](https://dms.antelopejs.com/docs/modules/mailing/configuration)
- [Templates and editor](https://dms.antelopejs.com/docs/modules/mailing/templates)
- [Sends and suppression list](https://dms.antelopejs.com/docs/modules/mailing/sends)
- [Send from code](https://dms.antelopejs.com/docs/modules/mailing/extending): sending a template, templates as code, importing past sends and DMS notifications
- [Webhooks](https://dms.antelopejs.com/docs/modules/mailing/webhooks): the generic provider event format and how to relay a provider
- [Automation nodes](https://dms.antelopejs.com/docs/modules/mailing/automation): the triggers, actions and data node for procedures
- [Troubleshooting](https://dms.antelopejs.com/docs/modules/mailing/faq)

The guide's sources live in [`packages/dms-mailing/docs`](./packages/dms-mailing/docs). The module ships the `dms-mailing` Claude Code skill in [`packages/dms-mailing/skills`](./packages/dms-mailing/skills), declared under `antelopeJs.skills`.

## Contributing

Read [CONTRIBUTING.md](./CONTRIBUTING.md) before opening a pull request. Start at the repository root. One `pnpm install` there installs the shared tooling and the backend, interface and Vue layer dependencies, and each package keeps its own lockfile. The playground installs on its own. It uses MongoDB at `mongodb://localhost:27017` (set `MONGO_URL` to change it) and sends to Ethereal, or to a local SMTP server when `SMTP_PORT` is set.

```bash
pnpm install
pnpm --dir packages/interface-dms-mailing build   # declarations needed by the backend
cd packages/dms-mailing
pnpm --dir playground install --ignore-workspace
pnpm dev            # backend on http://localhost:5010
pnpm frontend:dev   # dashboard on http://localhost:3001, in a second terminal
pnpm --dir ../.. run checks   # typecheck, lint, format, knip, layer tests, size, suppressions, sync
pnpm test           # backend (unit and integration), then the frontend layer
```

<details>
<summary>Repository notes</summary>

- Every text the backend declares uses the `$key` convention. The frontend resolves a string that starts with `$` against the i18n catalogs. Add keys to `frontend-vue/i18n/locales/mailing-en-GB.json` and to `mailing-fr-FR.json`.
- Every read goes through the DMS `useApiData`. The server render reads what a page shows and hands it to the browser. A drawer, a dialog or a preview frame reads its data when it opens, through the on-demand reads of `useMailingReads` (`immediate: false`). The editor does both: the server render hands it the template on a page load, and it reads the template again each time it opens from another page. Writes go through `useMailingApi`.
- The module implements the interface, so it names the interface as `workspace:~`, which `pnpm pack` writes as `~<interface version>`. The `@antelopejs/interface-dms-mailing` row of the [module README compatibility block](packages/dms-mailing/README.md#compatibility) shows that packed range. Inside the workspace, it resolves to the sibling package. Release the interface first, then the module, through the **Release** workflow: dispatch it with `package-directory` set to `packages/interface-dms-mailing`, then to `packages/dms-mailing`.
- `packages/dms-mailing/docs/design/design-v2-grill-me.md` and its second part, `design-v2-grill-me-2.md`, record the decisions behind the v2 redesign. The DMS site does not publish them.

</details>

## Part of AntelopeJS DMS

This module installs into [AntelopeJS DMS](https://github.com/AntelopeJS/dms), the open-source back office. Every module adds its pages to the same dashboard, behind the same sign-in and roles.

<!-- antelopejs-dms-modules:start -->

| Module                                                                   | What it adds                                                                                                                              |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- |
| [`dms-assistant`](https://github.com/AntelopeJS/dms-assistant)           | An assistant chat in the dashboard and its onboarding, on your own coding agent (Claude Code, Codex, Gemini CLI, Copilot CLI or OpenCode) |
| [`dms-database`](https://github.com/AntelopeJS/dms-database)             | Schemas, relation diagrams, a data browser and a query console                                                                            |
| [`dms-api`](https://github.com/AntelopeJS/dms-api)                       | API health, request logs, per-route statistics and a request tester                                                                       |
| [`dms-automation`](https://github.com/AntelopeJS/dms-automation)         | Node-graph automations on schedules, webhooks and DMS events, with a trace for every run                                                  |
| [`dms-mailing`](https://github.com/AntelopeJS/dms-mailing)               | E-mail templates in a block editor, versions, a send log and delivery metrics                                                             |
| [`dms-lang`](https://github.com/AntelopeJS/dms-lang)                     | Translation coverage, a translation matrix and a translation queue                                                                        |
| [`dms-media`](https://github.com/AntelopeJS/dms-media)                   | A media library with folders, per-folder permissions, image sizes and light editing                                                       |
| [`dms-saas`](https://github.com/AntelopeJS/dms-saas)                     | Self-service sign-up, plans that gate features, and Stripe billing                                                                        |
| [`dms-marketing`](https://github.com/AntelopeJS/dms-marketing)           | Traffic, conversion funnels with A/B splits and click heatmaps, without cookies                                                           |
| [`dms-antelope-cloud`](https://github.com/AntelopeJS/dms-antelope-cloud) | Publishes a project to Antelope Cloud                                                                                                     |
| [`dms-frontend`](https://github.com/AntelopeJS/dms-frontend)             | The `ajs dms` CLI, the Vue renderer and the SDK every frontend module builds on                                                           |

<!-- antelopejs-dms-modules:end -->

## License

[Apache-2.0](./LICENSE)

## Requirements

<!-- antelopejs-docs-node:start -->

This package requires Node.js `>=24`.
<!-- antelopejs-docs-node:end -->
