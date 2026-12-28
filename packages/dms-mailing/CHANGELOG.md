# Changelog

## v0.18.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.17.0...v0.18.0)

### 🚀 Enhancements

- Move to dms 0.34, with the corrections of the review ([#419](https://github.com/AntelopeJS/dms-mailing/pull/419))

### 🔥 Performance

- **settings:** Read only the ids and categories a category save compares ([#388](https://github.com/AntelopeJS/dms-mailing/pull/388))
- **notifications:** Declare the notification template only when it is missing ([#389](https://github.com/AntelopeJS/dms-mailing/pull/389))
- **events:** Read only the send fields an event needs ([#392](https://github.com/AntelopeJS/dms-mailing/pull/392))
- **templates:** Read only the template fields the Overview and attention use ([#393](https://github.com/AntelopeJS/dms-mailing/pull/393))
- **versions:** Read one version row, and the history without its content ([#394](https://github.com/AntelopeJS/dms-mailing/pull/394))
- **metrics:** Share identical tallies between the Overview's cards ([#395](https://github.com/AntelopeJS/dms-mailing/pull/395))
- **webhook:** Look the send of an event up once ([#398](https://github.com/AntelopeJS/dms-mailing/pull/398))
- **import:** Read the templates of an import together ([#399](https://github.com/AntelopeJS/dms-mailing/pull/399))
- **drawer:** Show a template's preview without waiting for its figures ([#400](https://github.com/AntelopeJS/dms-mailing/pull/400))
- **notify:** Count only the sends that can decide an alert ([#406](https://github.com/AntelopeJS/dms-mailing/pull/406))
- **sends:** Read one send's events through their index ([#411](https://github.com/AntelopeJS/dms-mailing/pull/411))
- **gallery:** Draw a thumbnail as soon as it is seen ([#407](https://github.com/AntelopeJS/dms-mailing/pull/407))
- **overview:** Find a test send through an index ([#408](https://github.com/AntelopeJS/dms-mailing/pull/408))
- **realtime:** Publish one created message per written batch of sends ([#397](https://github.com/AntelopeJS/dms-mailing/pull/397))
- **templates:** Answer the editor's template without its stored JSON strings ([#396](https://github.com/AntelopeJS/dms-mailing/pull/396))
- **send:** Preview the subject of a real send once ([#403](https://github.com/AntelopeJS/dms-mailing/pull/403))
- **retention:** Read a workspace's events by date in the nightly orphan pass ([#410](https://github.com/AntelopeJS/dms-mailing/pull/410))
- **webhook:** Write the status row with one upsert ([#412](https://github.com/AntelopeJS/dms-mailing/pull/412))
- **retention:** Retire a page of expired sends in one update ([#413](https://github.com/AntelopeJS/dms-mailing/pull/413))
- **retention:** Find the erased sends through the address index ([#414](https://github.com/AntelopeJS/dms-mailing/pull/414))

### 🩹 Fixes

- Correct the sends, figures and editor writes that went wrong ([#385](https://github.com/AntelopeJS/dms-mailing/pull/385))
- Stop losing drafts, settings and log rows (held for review) ([#386](https://github.com/AntelopeJS/dms-mailing/pull/386))
- Follow required variables, refuse a stale category list ([#387](https://github.com/AntelopeJS/dms-mailing/pull/387))
- **notify:** Alert an owner of two workspaces for each of them ([#401](https://github.com/AntelopeJS/dms-mailing/pull/401))
- Hold the alert, address and variable rules the docs state ([#402](https://github.com/AntelopeJS/dms-mailing/pull/402))
- Write dates in the reader's time zone, and copy over plain http ([#404](https://github.com/AntelopeJS/dms-mailing/pull/404))
- **webhook:** Refuse no event of a message whose events arrive together ([#415](https://github.com/AntelopeJS/dms-mailing/pull/415))
- **render:** Log an outage of the DMS renderer once, and its end ([#416](https://github.com/AntelopeJS/dms-mailing/pull/416))
- **deletion:** Keep nothing that is written while a workspace is deleted ([#418](https://github.com/AntelopeJS/dms-mailing/pull/418))

### 📦 Build

- **deps:** Update the AntelopeJS module locks ([#382](https://github.com/AntelopeJS/dms-mailing/pull/382))
- **deps:** Update the AntelopeJS module locks ([#409](https://github.com/AntelopeJS/dms-mailing/pull/409))

### 🏡 Chore

- **deps:** Update dependency @antelopejs/core to v1.27.1 ([#377](https://github.com/AntelopeJS/dms-mailing/pull/377))
- **deps:** Update dependency @antelopejs/interface-api to v0.4.2 ([#390](https://github.com/AntelopeJS/dms-mailing/pull/390))
- **deps:** Update non-major dependencies ([#391](https://github.com/AntelopeJS/dms-mailing/pull/391))

### ✅ Tests

- Fail when the behaviour breaks, and keep the webhook secret out of request evidence ([#405](https://github.com/AntelopeJS/dms-mailing/pull/405))
- Purge the junk tests and the waits that slowed CI ([#417](https://github.com/AntelopeJS/dms-mailing/pull/417))

#### ⚠️ Breaking Changes

- Move to dms 0.34, with the corrections of the review ([#419](https://github.com/AntelopeJS/dms-mailing/pull/419))

  - **Update this module together with `@antelopejs/dms` 0.34**,
  `@antelopejs/interface-dms` 0.24 and `@antelopejs/core` 1.27.2.
  - **`mailing:sends` carries one message per written batch of up to 500
  sends** (#397). A module that reads only `payload.ids[0]` misses sends:
  read every ID of `payload.ids`.

### ❤️ Contributors

- Antony Rizzitelli

## v0.17.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.16.0...v0.17.0)

### 🔥 Performance

- **tables:** Read what a page's rows need at once ([#367](https://github.com/AntelopeJS/dms-mailing/pull/367))
- **routes:** Read only the template fields three routes use ([#368](https://github.com/AntelopeJS/dms-mailing/pull/368))
- **metrics:** Count the latencies of the Overview in the database ([#370](https://github.com/AntelopeJS/dms-mailing/pull/370))

### 🩹 Fixes

- Write the rows and events of sends and imports in batches ([#364](https://github.com/AntelopeJS/dms-mailing/pull/364))
- **templates:** Archive a never-edited template on PostgreSQL ([#365](https://github.com/AntelopeJS/dms-mailing/pull/365))
- **docs:** Pass the Helio demo onboarding in the capture script ([#376](https://github.com/AntelopeJS/dms-mailing/pull/376))
- Settle the webhook URL, recipients, account deletion, suppression entries and stored authors ([#378](https://github.com/AntelopeJS/dms-mailing/pull/378))
- **deps:** Move to DMS 0.33, core 1.27 and dms-frontend 0.15 ([#380](https://github.com/AntelopeJS/dms-mailing/pull/380))

### 💅 Refactors

- Import each name from the file or package that declares it ([#372](https://github.com/AntelopeJS/dms-mailing/pull/372))
- **automation:** Use the shared registration lifecycle ([#366](https://github.com/AntelopeJS/dms-mailing/pull/366))

### 📖 Documentation

- Rewrite the mailing guide as 8 pages ([#369](https://github.com/AntelopeJS/dms-mailing/pull/369))

### 🏡 Chore

- **deps:** Update antelopejs packages ([#362](https://github.com/AntelopeJS/dms-mailing/pull/362))
- Check locales and docs versions with the shared commands ([#373](https://github.com/AntelopeJS/dms-mailing/pull/373))

### 🤖 CI

- Run the backend suite on PostgreSQL too ([#374](https://github.com/AntelopeJS/dms-mailing/pull/374))

### ❤️ Contributors

- Antony Rizzitelli

### Upgrade notes

- **This release needs DMS 0.33.** Upgrade `@antelopejs/dms` to `~0.33.0`, `@antelopejs/interface-dms` to `~0.23.0`, `@antelopejs/core` to `~1.27.0` and `@antelopejs/dms-frontend` to `~0.15.0` together with this module, and every other DMS module of the project to a release that accepts `@antelopejs/interface-dms` 0.23. The project does not start on a mix. Follow the [upgrade notes of DMS 0.33](https://github.com/AntelopeJS/dms/releases/tag/v0.33.0) first: everyone signs in once more, and production needs `DMS_OAUTH_RELAY_SECRET` on the frontend server.
- **Each workspace has its own entry for a suppressed address, on MongoDB as on PostgreSQL.** The ID of a new entry derives from the workspace and the address, and has 64 characters. Releases up to 0.16 derive it from the address only.

  Stored entries keep their ID, their reason and their effect, and you have nothing to run. The upgrade adds no entry: on MongoDB, a workspace lists an address that another one already had from its next permanent bounce, complaint or unsubscription, or when you add it by hand.

- **A 0.16 backend on the same database.** It stops sends to the addresses that this release lists. It can list such an address a second time, and the next start of this release then leaves one entry with the first reason. It looks a deleted account's entry up by the address and by the old ID only, so stop the 0.16 backends before you delete accounts.
- **Downgrade.** You can return to 0.16 without a change to the data. It then sends to the addresses of deleted accounts, whose entries hold a pseudonym, until you upgrade again.

## v0.16.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.15.1...v0.16.0)

### 🚀 Enhancements

- Event store: logs and events in an opt-in database ([#360](https://github.com/AntelopeJS/dms-mailing/pull/360))

### 🔥 Performance

- Draw the template editor on the server and rebuild less in development ([#357](https://github.com/AntelopeJS/dms-mailing/pull/357))

### 📦 Build

- **deps:** Update the AntelopeJS module locks ([#352](https://github.com/AntelopeJS/dms-mailing/pull/352))
- **deps:** Update the AntelopeJS module locks ([#356](https://github.com/AntelopeJS/dms-mailing/pull/356))

### 🏡 Chore

- **deps:** Update antelopejs packages ([#350](https://github.com/AntelopeJS/dms-mailing/pull/350))

#### ⚠️ Breaking Changes

- Event store: logs and events in an opt-in database ([#360](https://github.com/AntelopeJS/dms-mailing/pull/360))

### ❤️ Contributors

- Antony Rizzitelli

### Upgrade notes

- **Breaking: the project needs an event store, or it does not start.** Mailing keeps the events of its sends through `@antelopejs/interface-event-store`. Add its default provider to the `modules` of `antelope.config.ts`:

  ```typescript
  "event-store-database": {
    source: { type: "package", package: "@antelopejs/event-store-database", version: "~0.1.0" },
  },
  ```

  No migration runs: the events stay in the `mailing_send_events` table of the main database, with the same rows. On `@antelopejs/postgres`, indexes on `at`, on `at` and the event's ID, and on `sendId` and `at` replace the `sendId` index. `@antelopejs/mongodb` adds the same indexes and keeps the old one.

- **Retention.** The event store deletes each event once the event itself is older than **Keep sends for**. A send that is still active can lose its oldest events before the send goes.
- **Webhooks.** An event that carries `details.eventId` and no `at` takes the date of its send, no longer the time it was received. Send `at` to show when it happened. An event delivered twice at the same moment counts once when it carries a `details.eventId` or an `at`. For that, each send keeps the IDs of its last 20 events in a new `json_recent_events` column, which an existing send fills from its next event on.
- **Deleted accounts.** A send whose recipient deleted their account takes no more events.

## v0.15.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.15.0...v0.15.1)

### 📦 Build

- **deps:** Update the AntelopeJS module locks ([#336](https://github.com/AntelopeJS/dms-mailing/pull/336))
- **deps:** Update the AntelopeJS module locks ([#341](https://github.com/AntelopeJS/dms-mailing/pull/341))
- **deps:** Update the AntelopeJS module locks ([#343](https://github.com/AntelopeJS/dms-mailing/pull/343))
- **deps:** Update the AntelopeJS module locks ([#347](https://github.com/AntelopeJS/dms-mailing/pull/347))

### 🏡 Chore

- **frontend-vue:** Design systems that restyle shape, type, shell and… ([#340](https://github.com/AntelopeJS/dms-mailing/pull/340))
- **deps:** Update antelopejs packages ([#337](https://github.com/AntelopeJS/dms-mailing/pull/337))
- **deps:** Update antelopejs packages ([#342](https://github.com/AntelopeJS/dms-mailing/pull/342))
- **deps:** Update non-major dependencies ([#345](https://github.com/AntelopeJS/dms-mailing/pull/345))
- **deps:** Update dependency @types/node to ^24.19.5 ([#344](https://github.com/AntelopeJS/dms-mailing/pull/344))
- **deps:** Update pnpm to v10.34.10 ([#346](https://github.com/AntelopeJS/dms-mailing/pull/346))
- Pin released interface-dms 0.21.5 and dms 0.31.13 (Wfd02531b-15) ([#349](https://github.com/AntelopeJS/dms-mailing/pull/349))

### ✅ Tests

- Store the contract template under the subject's name (Wfd02531b-8) ([#348](https://github.com/AntelopeJS/dms-mailing/pull/348))

### ❤️ Contributors

- Antony Rizzitelli

## v0.15.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.14.0...v0.15.0)

### 🩹 Fixes

- **deps:** Accept interface-dms 0.21.0 and dms 0.31.1 ([#335](https://github.com/AntelopeJS/dms-mailing/pull/335))

### 📦 Build

- **deps:** Update the AntelopeJS module locks ([#333](https://github.com/AntelopeJS/dms-mailing/pull/333))

### 🏡 Chore

- **deps:** Dms, dms-frontend and api ready to release together on… ([#330](https://github.com/AntelopeJS/dms-mailing/pull/330))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.11.9 ([#332](https://github.com/AntelopeJS/dms-mailing/pull/332))
- **deps:** Update antelopejs packages ([#331](https://github.com/AntelopeJS/dms-mailing/pull/331))

### ❤️ Contributors

- Antony Rizzitelli

## v0.14.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.13.1...v0.14.0)

### 🩹 Fixes

- **deps:** Dms, dms-frontend and api ready to release together on… ([#326](https://github.com/AntelopeJS/dms-mailing/pull/326))

### 🏡 Chore

- **deps:** Update antelopejs packages ([#321](https://github.com/AntelopeJS/dms-mailing/pull/321))

### ❤️ Contributors

- Antony Rizzitelli

## v0.13.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.13.0...v0.13.1)

### 🩹 Fixes

- **gdpr:** Erase a deleted user from every mailing table and run the user-data contract ([#322](https://github.com/AntelopeJS/dms-mailing/pull/322))
- **templates:** Store template authors by user id and resolve their name when read ([#323](https://github.com/AntelopeJS/dms-mailing/pull/323))

### 🏡 Chore

- **deps:** Update dependency @antelopejs/tooling-configs to v0.11.7 ([#318](https://github.com/AntelopeJS/dms-mailing/pull/318))
- **deps:** Update dependency @antelopejs/tooling-configs to v0.11.8 ([#324](https://github.com/AntelopeJS/dms-mailing/pull/324))

### ❤️ Contributors

- Antony Rizzitelli

## v0.13.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.12.2...v0.13.0)

### 🩹 Fixes

- **deps:** Take interface-dms 0.19, dms 0.28 and dms-automation 0.15 ([#320](https://github.com/AntelopeJS/dms-mailing/pull/320))

### ❤️ Contributors

- Antony Rizzitelli

## v0.12.2

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.12.1...v0.12.2)

### 🩹 Fixes

- Install mocha for the backend tests and hoist an await out of Promise.all ([#311](https://github.com/AntelopeJS/dms-mailing/pull/311))

### 💅 Refactors

- **frontend-vue:** Remove the dead code Knip reports ([#307](https://github.com/AntelopeJS/dms-mailing/pull/307))

### 📖 Documentation

- Trim AGENTS.md lines a check or script already states ([#308](https://github.com/AntelopeJS/dms-mailing/pull/308))

### 📦 Build

- **deps:** Depend on the stable tooling-configs 0.11.1 ([#309](https://github.com/AntelopeJS/dms-mailing/pull/309))
- **deps:** Update the AntelopeJS module locks ([#312](https://github.com/AntelopeJS/dms-mailing/pull/312))
- **deps:** Update the AntelopeJS module locks ([#314](https://github.com/AntelopeJS/dms-mailing/pull/314))
- **deps:** Update the AntelopeJS module locks ([#315](https://github.com/AntelopeJS/dms-mailing/pull/315))
- Keep the dms-mailing lockfile importers on a root install ([#317](https://github.com/AntelopeJS/dms-mailing/pull/317))

### 🏡 Chore

- **deps:** Update dependency @types/node to ^24.19.4 ([#298](https://github.com/AntelopeJS/dms-mailing/pull/298))
- **deps:** Update antelopejs tooling configs ([#285](https://github.com/AntelopeJS/dms-mailing/pull/285))
- **deps:** Update antelopejs packages ([#310](https://github.com/AntelopeJS/dms-mailing/pull/310))
- **deps:** Update dependency @antelopejs/dms to v0.26.2 ([#313](https://github.com/AntelopeJS/dms-mailing/pull/313))
- Run knip in full in checks and remove the dead exports ([#316](https://github.com/AntelopeJS/dms-mailing/pull/316))

### ❤️ Contributors

- Antony Rizzitelli

## v0.12.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.12.0...v0.12.1)

### 🚀 Enhancements

- **mailing:** Make the logo a block instead of injecting it ([#305](https://github.com/AntelopeJS/dms-mailing/pull/305))
- **pages:** Tag custom components with their level and made-of list ([#306](https://github.com/AntelopeJS/dms-mailing/pull/306))

### ❤️ Contributors

- Antony Rizzitelli

## v0.12.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.11.1...v0.12.0)

### 🚀 Enhancements

- **declarations:** Refuse declared templates with a missing locale, an emoji or an undeclared variable ([#280](https://github.com/AntelopeJS/dms-mailing/pull/280))
- **dms-mailing:** Automation triggers, actions and data node for mailing ([#226](https://github.com/AntelopeJS/dms-mailing/pull/226))

### 🩹 Fixes

- **declarations:** Refuse emoji forms of ©®™, raise on null locales, align docs ([#283](https://github.com/AntelopeJS/dms-mailing/pull/283))
- Promote work/2026-12-06-fix-the-bugs-and-gaps-found-in-the-2026-93556d1c to main ([#300](https://github.com/AntelopeJS/dms-mailing/pull/300))
- **hooks:** Export sends, purge on workspace deletion and pseudonymise on account deletion ([#301](https://github.com/AntelopeJS/dms-mailing/pull/301))
- **automation:** Store and read back a procedure origin's name ([#302](https://github.com/AntelopeJS/dms-mailing/pull/302))
- Promote work/2026-12-04-design-system-rollout-land-alessaloisio-63196624 to main ([#286](https://github.com/AntelopeJS/dms-mailing/pull/286))

### 📦 Build

- **deps:** Update the AntelopeJS module locks ([#276](https://github.com/AntelopeJS/dms-mailing/pull/276))
- **deps:** Update @antelopejs/tooling-configs to 0.10.20 ([#278](https://github.com/AntelopeJS/dms-mailing/pull/278))
- **deps:** Update @antelopejs/tooling-configs to 0.10.21 ([#279](https://github.com/AntelopeJS/dms-mailing/pull/279))

### 🏡 Chore

- **deps:** Update antelopejs packages ([#275](https://github.com/AntelopeJS/dms-mailing/pull/275))
- **deps:** Update antelopejs packages ([#282](https://github.com/AntelopeJS/dms-mailing/pull/282))
- **deps:** Update non-major dependencies ([#297](https://github.com/AntelopeJS/dms-mailing/pull/297))

### ❤️ Contributors

- Antony Rizzitelli
- Thomas

## v0.11.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.11.0...v0.11.1)

### 🩹 Fixes

- **lint:** Satisfy antelopejs(no-inherited-key-lookup) ([#271](https://github.com/AntelopeJS/dms-mailing/pull/271))

### 📦 Build

- **deps:** Pin dms 0.25.3 for the journey-backend port fix ([#258](https://github.com/AntelopeJS/dms-mailing/pull/258))
- **deps:** Move to tooling-configs 0.10.15 for the visibility-based runners ([#260](https://github.com/AntelopeJS/dms-mailing/pull/260))
- **deps:** Update the AntelopeJS module locks ([#263](https://github.com/AntelopeJS/dms-mailing/pull/263))
- **deps:** Update the AntelopeJS module locks ([#266](https://github.com/AntelopeJS/dms-mailing/pull/266))
- **deps:** Move to core 1.25, dms 0.25.7 and tooling-configs 0.10.18 ([#267](https://github.com/AntelopeJS/dms-mailing/pull/267))
- **deps:** Update the AntelopeJS module locks ([#268](https://github.com/AntelopeJS/dms-mailing/pull/268))
- **deps:** Update the AntelopeJS module locks ([#270](https://github.com/AntelopeJS/dms-mailing/pull/270))

### 🏡 Chore

- **deps:** Update dependency @antelopejs/tooling-configs to v0.10.16 ([#262](https://github.com/AntelopeJS/dms-mailing/pull/262))
- **deps:** Update antelopejs packages ([#261](https://github.com/AntelopeJS/dms-mailing/pull/261))
- **deps:** Update @antelopejs/tooling-configs to v0.10.19 ([#264](https://github.com/AntelopeJS/dms-mailing/pull/264))
- **deps:** Update antelopejs packages ([#265](https://github.com/AntelopeJS/dms-mailing/pull/265))

### 🤖 CI

- Drop the repo-local playground lockfile check ([#269](https://github.com/AntelopeJS/dms-mailing/pull/269))

### ❤️ Contributors

- Antony Rizzitelli

## v0.11.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.10.10...v0.11.0)

### 📦 Build

- Bump tooling-configs to 0.10.7 and fix buildTimeline suppressed doc ([#235](https://github.com/AntelopeJS/dms-mailing/pull/235))
- **deps:** Update the AntelopeJS module locks ([#243](https://github.com/AntelopeJS/dms-mailing/pull/243))
- **deps:** Land dms 0.24.2, core 1.24.8 and rimraf 6.1.4 with one copy per interface ([#245](https://github.com/AntelopeJS/dms-mailing/pull/245))
- **deps:** Pin dms 0.24.3 stable in place of the preview ([#248](https://github.com/AntelopeJS/dms-mailing/pull/248))
- **deps:** Update the AntelopeJS module locks ([#253](https://github.com/AntelopeJS/dms-mailing/pull/253))
- **deps:** Move to dms 0.25.0, interface-dms 0.17.3 and tooling-configs 0.10.14 ([#254](https://github.com/AntelopeJS/dms-mailing/pull/254))
- **deps:** Require @antelopejs/dms-frontend 0.11.11 and @antelopejs/dms 0.25 ([#255](https://github.com/AntelopeJS/dms-mailing/pull/255))
- **deps:** Pin dms 0.25.2 for the e2e frontend build cache ([#257](https://github.com/AntelopeJS/dms-mailing/pull/257))

### 🏡 Chore

- **deps:** Update dependency @antelopejs/mongodb to v1.8.15 ([#237](https://github.com/AntelopeJS/dms-mailing/pull/237))
- **deps:** Update dependency @vitejs/plugin-vue to v6.0.11 ([#238](https://github.com/AntelopeJS/dms-mailing/pull/238))
- **deps:** Update dependency vitest to v4.1.12 ([#242](https://github.com/AntelopeJS/dms-mailing/pull/242))
- **build:** Build the interface by its path in the module build ([#240](https://github.com/AntelopeJS/dms-mailing/pull/240))
- **deps:** Update dependency @antelopejs/core to v1.24.8 ([#232](https://github.com/AntelopeJS/dms-mailing/pull/232))
- **deps:** Update antelopejs tooling configs ([#251](https://github.com/AntelopeJS/dms-mailing/pull/251))
- **deps:** Update antelopejs packages ([#250](https://github.com/AntelopeJS/dms-mailing/pull/250))
- **deps:** Update non-major dependencies ([#252](https://github.com/AntelopeJS/dms-mailing/pull/252))

### ✅ Tests

- **e2e:** Assert the $dms missing-permission refusal key in the access journey ([#244](https://github.com/AntelopeJS/dms-mailing/pull/244))

### 🤖 CI

- Sync at tooling-configs 0.10.11 and run backend-tests on literal runners ([#249](https://github.com/AntelopeJS/dms-mailing/pull/249))

#### ⚠️ Breaking Changes

- **deps:** Require @antelopejs/dms-frontend 0.11.11 and @antelopejs/dms 0.25 ([#255](https://github.com/AntelopeJS/dms-mailing/pull/255))

### ❤️ Contributors

- Antony Rizzitelli
- dada-sudo

## v0.10.10

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.10.9...v0.10.10)

### 🩹 Fixes

- **release:** Restore the release-it config of both packages ([#233](https://github.com/AntelopeJS/dms-mailing/pull/233))
- **release:** Restore the release-it devDependencies of both packages ([#234](https://github.com/AntelopeJS/dms-mailing/pull/234))

### 🏡 Chore

- Drop the hand-copied release hooks and typecheck the Vue layer tests ([#230](https://github.com/AntelopeJS/dms-mailing/pull/230))
- **deps:** Update antelopejs modules ([#231](https://github.com/AntelopeJS/dms-mailing/pull/231))

### ❤️ Contributors

- Antony Rizzitelli

## v0.10.9

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.10.8...v0.10.9)

### 🩹 Fixes

- State liveHold.whileOnScreen on the sends log ([#227](https://github.com/AntelopeJS/dms-mailing/pull/227))

### 🏡 Chore

- Adopt tooling-configs 0.10 and bring frontend-vue under the comment rule ([#225](https://github.com/AntelopeJS/dms-mailing/pull/225))
- **deps:** Update antelopejs modules ([#229](https://github.com/AntelopeJS/dms-mailing/pull/229))

### ❤️ Contributors

- Antony Rizzitelli

## v0.10.8

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.10.7...v0.10.8)

### 📦 Build

- **deps:** Move to zod 4 and interface-dms 0.16 ([#224](https://github.com/AntelopeJS/dms-mailing/pull/224))

### ❤️ Contributors

- Antony Rizzitelli

## v0.10.7

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.10.6...v0.10.7)

### 🚀 Enhancements

- **dms-mailing:** Mail DMS notifications through the e-mail channel ([#197](https://github.com/AntelopeJS/dms-mailing/pull/197))

### 🤖 CI

- Re-sync the AntelopeJS pack for the release app ([#219](https://github.com/AntelopeJS/dms-mailing/pull/219))
- Adopt the shared module lock refresh and checks ([#220](https://github.com/AntelopeJS/dms-mailing/pull/220))
- Stop forwarding the retired RELEASE_GITHUB_TOKEN ([#221](https://github.com/AntelopeJS/dms-mailing/pull/221))

### ❤️ Contributors

- Maxime Westhoven
- Antony Rizzitelli

## v0.10.6

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.10.5...v0.10.6)

### 🚀 Enhancements

- **dms-mailing:** Send template e-mails with attachments ([#201](https://github.com/AntelopeJS/dms-mailing/pull/201))
- **dms-mailing:** Add cc and a per-send reply-to to template e-mails ([#213](https://github.com/AntelopeJS/dms-mailing/pull/213))

### 📦 Build

- **deps:** Depend on the interface-dms 0.15 preview for the release train ([#215](https://github.com/AntelopeJS/dms-mailing/pull/215))
- **deps:** Move the dms previews to the released stable versions ([#217](https://github.com/AntelopeJS/dms-mailing/pull/217))

### 🏡 Chore

- **e2e:** Delete the verify skill and its dms-control references ([#210](https://github.com/AntelopeJS/dms-mailing/pull/210))

### ✅ Tests

- **e2e:** Run the journeys on pull requests and in the merge queue, and the verify checks as tests ([#207](https://github.com/AntelopeJS/dms-mailing/pull/207))
- **e2e:** Run the HTTP journeys as integration tests and every inventory line in CI ([#208](https://github.com/AntelopeJS/dms-mailing/pull/208))
- **e2e:** Run the journeys suite without the verify skill or dms-control ([#209](https://github.com/AntelopeJS/dms-mailing/pull/209))
- **dms-mailing:** Give the journeys cleanup hook a timeout sized for Windows ([#214](https://github.com/AntelopeJS/dms-mailing/pull/214))

### ❤️ Contributors

- Antony Rizzitelli
- Maxime Westhoven

## v0.10.5

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.10.4...v0.10.5)

### 🩹 Fixes

- **deps:** Move the DMS pins to the released 0.21 line ([#204](https://github.com/AntelopeJS/dms-mailing/pull/204))

### ❤️ Contributors

- Antony Rizzitelli

## v0.10.4

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.10.3...v0.10.4)

### 🩹 Fixes

- **deps:** Name the sibling interface with workspace:^ ([#196](https://github.com/AntelopeJS/dms-mailing/pull/196))
- **docs:** List the packed range for the sibling interface in the README ([#198](https://github.com/AntelopeJS/dms-mailing/pull/198))

### ❤️ Contributors

- Antony Rizzitelli

## v0.10.3

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.10.2...v0.10.3)

### 🔥 Performance

- **sends:** Filter provider failures in the query when sending them again ([#193](https://github.com/AntelopeJS/dms-mailing/pull/193))
- **metrics:** Count send figures in the database query ([#194](https://github.com/AntelopeJS/dms-mailing/pull/194))

### 🩹 Fixes

- **release:** Build the interface before the release lint ([#195](https://github.com/AntelopeJS/dms-mailing/pull/195))
- **deps:** Depend on the stable @antelopejs/tooling-configs

### 💅 Refactors

- **frontend:** Check DMS component names with the shared assertDmsComponents ([#184](https://github.com/AntelopeJS/dms-mailing/pull/184))

### 📦 Build

- **deps:** Move to the batch drivers and the 15 November platform releases ([#185](https://github.com/AntelopeJS/dms-mailing/pull/185))
- Move to @antelopejs/tooling-configs 0.8 and the three-tier CI ([#186](https://github.com/AntelopeJS/dms-mailing/pull/186))
- **release:** Publish dms-mailing through the shared release hook ([#188](https://github.com/AntelopeJS/dms-mailing/pull/188))

### ✅ Tests

- **e2e:** Run the verify skill's journeys as a Playwright suite in CI ([#191](https://github.com/AntelopeJS/dms-mailing/pull/191))

### ❤️ Contributors

- Antony Rizzitelli

## v0.10.2

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.10.1...v0.10.2)

### 🩹 Fixes

- Accept interface-dms-automation 0.7 that dms-automation 0.11 provides ([#183](https://github.com/AntelopeJS/dms-mailing/pull/183))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.10.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.10.0...v0.10.1)

### 🩹 Fixes

- **frontend:** Name the DMS 0.20 components the layer renders ([#182](https://github.com/AntelopeJS/dms-mailing/pull/182))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.10.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.9.2...v0.10.0)

### 🩹 Fixes

- **settings:** ⚠️  Read stored category labels as localized texts only ([#177](https://github.com/AntelopeJS/dms-mailing/pull/177))
- **templates:** Keep the template name when a publish is stored ([#178](https://github.com/AntelopeJS/dms-mailing/pull/178))

### 💅 Refactors

- **frontend:** Give every Vue component a multi-word name ([#172](https://github.com/AntelopeJS/dms-mailing/pull/172))
- **test:** Split the test suites that exceed the function length cap ([#173](https://github.com/AntelopeJS/dms-mailing/pull/173))
- **templates:** Read stored JSON columns through a guard per column ([#174](https://github.com/AntelopeJS/dms-mailing/pull/174))

### 📦 Build

- ⚠️  Raise @antelopejs ranges to the November releases and compare the backend-boundary message as-is ([#181](https://github.com/AntelopeJS/dms-mailing/pull/181))

### 🏡 Chore

- **release:** @antelopejs/interface-dms-mailing v0.11.0 ([4a8c2e0](https://github.com/AntelopeJS/dms-mailing/commit/4a8c2e0))

### ✅ Tests

- **declarations:** Check the missing-tenant refusals from plain JavaScript ([#175](https://github.com/AntelopeJS/dms-mailing/pull/175))
- **frontend:** Load the gallery display plugin outside the timed test body ([#179](https://github.com/AntelopeJS/dms-mailing/pull/179))
- **frontend:** Forbid dynamic imports inside layer test bodies ([#180](https://github.com/AntelopeJS/dms-mailing/pull/180))

### 🤖 CI

- Run the checks and the backend tests on Windows ([#176](https://github.com/AntelopeJS/dms-mailing/pull/176))

#### ⚠️ Breaking Changes

- **settings:** ⚠️  Read stored category labels as localized texts only ([#177](https://github.com/AntelopeJS/dms-mailing/pull/177))
- ⚠️  Raise @antelopejs ranges to the November releases and compare the backend-boundary message as-is ([#181](https://github.com/AntelopeJS/dms-mailing/pull/181))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.9.2

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.9.1...v0.9.2)

### 🔥 Performance

- **metrics:** Read only the send fields the figures use ([#166](https://github.com/AntelopeJS/dms-mailing/pull/166))
- **metrics:** Group sends in linear time ([#167](https://github.com/AntelopeJS/dms-mailing/pull/167))
- **metrics:** Count the attention feed's test sends instead of matching them ([#168](https://github.com/AntelopeJS/dms-mailing/pull/168))
- **templates:** Read the sent template slugs with one distinct query ([#169](https://github.com/AntelopeJS/dms-mailing/pull/169))

### 🩹 Fixes

- **release:** Regenerate the module README table when the interface bumps ([#171](https://github.com/AntelopeJS/dms-mailing/pull/171))

### 📦 Build

- **deps:** Bump @antelopejs/tooling-configs to 0.5.0 ([#165](https://github.com/AntelopeJS/dms-mailing/pull/165))
- **deps:** Bump @antelopejs/tooling-configs to 0.5.1 ([#170](https://github.com/AntelopeJS/dms-mailing/pull/170))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.9.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.9.0...v0.9.1)

### 🚀 Enhancements

- **skills:** Add the verify-dms-mailing and formal-dms-mailing verification skills ([#129](https://github.com/AntelopeJS/dms-mailing/pull/129))
- **skills:** Add a formal check of template slug creation races ([#143](https://github.com/AntelopeJS/dms-mailing/pull/143))
- **interface-dms-mailing:** Declare the webhook secret of a workspace ([#164](https://github.com/AntelopeJS/dms-mailing/pull/164))

### 🩹 Fixes

- **verify:** Regenerate the deps lockfile for @antelopejs/core 1.21 ([#147](https://github.com/AntelopeJS/dms-mailing/pull/147))
- **verify:** Match feature covers to the files their journeys exercise ([#148](https://github.com/AntelopeJS/dms-mailing/pull/148))
- **webhook:** Read only the webhook's own refusal reasons from a test answer ([#157](https://github.com/AntelopeJS/dms-mailing/pull/157))
- **layer:** Pass useSortable the list as a ref, not a getter ([#156](https://github.com/AntelopeJS/dms-mailing/pull/156))
- **editor:** Show branding.logo.email in the canvas header, as the sent e-mail does ([#158](https://github.com/AntelopeJS/dms-mailing/pull/158))
- **import:** Write an imported send before its events ([#159](https://github.com/AntelopeJS/dms-mailing/pull/159))
- **templates:** Open the template details drawer again ([#160](https://github.com/AntelopeJS/dms-mailing/pull/160))

### 📖 Documentation

- Name the released module version ([#140](https://github.com/AntelopeJS/dms-mailing/pull/140))
- **permissions:** Say that mailing.send is owner-only like every module permission ([#153](https://github.com/AntelopeJS/dms-mailing/pull/153))
- **sends:** Say the log on screen holds new sends behind a pill ([#161](https://github.com/AntelopeJS/dms-mailing/pull/161))
- **readme:** Open with the AntelopeJS DMS module kit ([#163](https://github.com/AntelopeJS/dms-mailing/pull/163))

### 📦 Build

- **deps:** Bump @antelopejs packages to the 2026-11-06 releases ([#146](https://github.com/AntelopeJS/dms-mailing/pull/146))
- **test:** Pin the DMS stack modules the backend tests run, bumped by Renovate ([#152](https://github.com/AntelopeJS/dms-mailing/pull/152))
- **deps:** Bump @antelopejs/dms to 0.18.2 and drop verify publish ([#162](https://github.com/AntelopeJS/dms-mailing/pull/162))

### 🏡 Chore

- Remove the .amp directory ([#141](https://github.com/AntelopeJS/dms-mailing/pull/141))
- **verify:** Remove seeded runs from the verification skill ([#142](https://github.com/AntelopeJS/dms-mailing/pull/142))
- **ci:** Remove the weekly mutation caller ([#144](https://github.com/AntelopeJS/dms-mailing/pull/144))
- **release:** @antelopejs/interface-dms-mailing v0.10.1 ([978418f](https://github.com/AntelopeJS/dms-mailing/commit/978418f))

### ✅ Tests

- **backend:** Sign the owner in once per run instead of once per test ([#149](https://github.com/AntelopeJS/dms-mailing/pull/149))

### 🤖 CI

- Call ci-node.yml@v1 ([#145](https://github.com/AntelopeJS/dms-mailing/pull/145))
- Save the antelope module cache on every run ([#150](https://github.com/AntelopeJS/dms-mailing/pull/150))
- **lint:** Check the verify deps lockfile against its manifest ([#151](https://github.com/AntelopeJS/dms-mailing/pull/151))
- **test:** Commit the module locks of a Renovate bump and prune the replaced ones ([#155](https://github.com/AntelopeJS/dms-mailing/pull/155))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.9.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.8.0...v0.9.0)

### 📖 Documentation

- **github:** Send questions and ideas to Discord ([#121](https://github.com/AntelopeJS/dms-mailing/pull/121))

### 🏡 Chore

- Land the cleanup campaign on main ([#139](https://github.com/AntelopeJS/dms-mailing/pull/139))
- **release:** @antelopejs/interface-dms-mailing v0.10.0 ([5c3effb](https://github.com/AntelopeJS/dms-mailing/commit/5c3effb))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))

## v0.8.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.7.1...v0.8.0)

### 🚀 Enhancements

- **frontend:** Enforce the backend boundary in production builds ([#80](https://github.com/AntelopeJS/dms-mailing/pull/80))

### 🩹 Fixes

- Require @antelopejs/mongodb 1.5.1, which builds unique indexes before queries ([#76](https://github.com/AntelopeJS/dms-mailing/pull/76))
- **playground:** Declare the frontend, so renderer 0.9 serves it ([#73](https://github.com/AntelopeJS/dms-mailing/pull/73))
- **mailing:** Present API failures once through DMS core ([#111](https://github.com/AntelopeJS/dms-mailing/pull/111))

### 💅 Refactors

- Clean up the tests, comments, types and oversize files ([#78](https://github.com/AntelopeJS/dms-mailing/pull/78))
- **amp:** Narrow the forwarded location header with a JSDoc type guard ([#81](https://github.com/AntelopeJS/dms-mailing/pull/81))

### 📖 Documentation

- **changelog:** Upgrade notes of interface-dms-mailing 0.9.1 ([#71](https://github.com/AntelopeJS/dms-mailing/pull/71))
- **changelog:** Upgrade notes of dms-mailing 0.7.1 ([#72](https://github.com/AntelopeJS/dms-mailing/pull/72))
- **readme:** Link the DMS in the opening line ([#100](https://github.com/AntelopeJS/dms-mailing/pull/100))
- **readme:** Use one Discord invite ([#97](https://github.com/AntelopeJS/dms-mailing/pull/97))

### 📦 Build

- **deps:** Bump @antelopejs/tooling-configs to 0.2.17 ([#82](https://github.com/AntelopeJS/dms-mailing/pull/82))

### 🏡 Chore

- Adopt the guardrail pack from tooling-configs 0.2.0 ([#74](https://github.com/AntelopeJS/dms-mailing/pull/74))
- Configure Renovate with the shared preset ([#75](https://github.com/AntelopeJS/dms-mailing/pull/75))

### ✅ Tests

- **skills:** Add eval cases for dms-mailing ([#77](https://github.com/AntelopeJS/dms-mailing/pull/77))

### ❤️ Contributors

- Antony Rizzitelli ([@Upd4ting](http://github.com/Upd4ting))
- Alessandro Aloisio ([@alessaloisio](http://github.com/alessaloisio))

## v0.7.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.7.0...v0.7.1)

### Upgrade notes

- Runs on `@antelopejs/dms` `>=0.11.0`, `@antelopejs/interface-dms` `>=0.9.0`, `@antelopejs/dms-frontend` `>=0.9.0 <0.10.0`, `@antelopejs/interface-data-api` `>=0.4.0` ([#69](https://github.com/AntelopeJS/dms-mailing/pull/69)). **Upgrade together with dms 0.11 and dms-frontend 0.9.**
- **Breaking: the database module must enforce unique indexes** ([#68](https://github.com/AntelopeJS/dms-mailing/pull/68)). A template's slug is a unique index (`@antelopejs/interface-database` `>=0.1.11`, `@antelopejs/interface-database-decorators` `>=0.1.10`): use `@antelopejs/mongodb` ≥ 1.5.0 or `@antelopejs/postgres` ≥ 0.2.2. RethinkDB refuses this schema. The `mailing_template_slugs` table (slug claims) is gone; creating or duplicating a template on a taken slug answers `409 $dms_mailing.errors.duplicate_slug`.
- **Breaking:** declared templates and categories are written once ([#66](https://github.com/AntelopeJS/dms-mailing/pull/66)). An existing slug or category id is `kept`, whatever the code declares next; `declaredHash`, `pendingDeclaredHash`, `declarationSeedRevision` and `json_declared_categories` are no longer written. No migration: reset the database.
- **Breaking:** the database ready gate is removed ([#65](https://github.com/AntelopeJS/dms-mailing/pull/65)). Call `DeclareTemplate`, `DeclareTemplateCategory`, `DeclareSender` and `ImportSends` from a `Hook.TENANT_BEING_PROVISIONED` handler.
- A declared template is created already published as version 1, in one write: concurrent declarations of one slug answer one `created` and `kept` for the others, all at version 1 ([#70](https://github.com/AntelopeJS/dms-mailing/pull/70)).

### 🚀 Enhancements

- **settings:** Offer the module default on the settings fields that have one ([#67](https://github.com/AntelopeJS/dms-mailing/pull/67))

### 🩹 Fixes

- **declarations:** Create a declared template already published, in one write ([#70](https://github.com/AntelopeJS/dms-mailing/pull/70))

### 💅 Refactors

- **declarations:** Drop the database ready gate ([#65](https://github.com/AntelopeJS/dms-mailing/pull/65))
- **declarations:** Write declared templates and categories once ([#66](https://github.com/AntelopeJS/dms-mailing/pull/66))
- **templates:** A unique slug index instead of slug claims ([#68](https://github.com/AntelopeJS/dms-mailing/pull/68))

### 📦 Build

- **deps:** Run on dms 0.11, interface-dms 0.9 and dms-frontend 0.9 ([#69](https://github.com/AntelopeJS/dms-mailing/pull/69))

### 🏡 Chore

- **release:** @antelopejs/interface-dms-mailing v0.9.1 ([4b09056](https://github.com/AntelopeJS/dms-mailing/commit/4b09056))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.7.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.6.1...v0.7.0)

### 🚀 Enhancements

- **frontend:** The frontend registration as a pure function, declared as dmsFrontend ([#60](https://github.com/AntelopeJS/dms-mailing/pull/60))
- Declare the sender, localized template names and category labels, locale-formatted amounts and dates ([#53](https://github.com/AntelopeJS/dms-mailing/pull/53))
- **mailing:** Adopt the DMS page toolbar and live mode on Overview and Sends ([#55](https://github.com/AntelopeJS/dms-mailing/pull/55))
- **sends:** Open a send in a resizable right drawer ([#57](https://github.com/AntelopeJS/dms-mailing/pull/57))

### 🩹 Fixes

- **templates:** Drop the category quick filter dms#370 refuses ([#59](https://github.com/AntelopeJS/dms-mailing/pull/59), [#370](https://github.com/AntelopeJS/dms-mailing/issues/370))
- **templates:** Render the gallery without skeleton flashes or layout shift ([#56](https://github.com/AntelopeJS/dms-mailing/pull/56))

### 📦 Build

- Require interface-dms-mailing 0.9 and interface-dms 0.8 ([#63](https://github.com/AntelopeJS/dms-mailing/pull/63))
- Run on @antelopejs/dms 0.10 and @antelopejs/dms-frontend 0.8 ([#64](https://github.com/AntelopeJS/dms-mailing/pull/64))

### 🏡 Chore

- **release:** @antelopejs/interface-dms-mailing v0.9.0 ([613367c](https://github.com/AntelopeJS/dms-mailing/commit/613367c))

### ✅ Tests

- Give the DMS in the test stack the render secret dms 0.10 requires ([#61](https://github.com/AntelopeJS/dms-mailing/pull/61))

### ❤️ Contributors

- Maxime Westhoven <maxime@altab.be>
- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.6.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.6.0...v0.6.1)

### 🩹 Fixes

- **frontend:** Run on @antelopejs/dms-frontend 0.7 ([#58](https://github.com/AntelopeJS/dms-mailing/pull/58))

### 📖 Documentation

- Clarify learning paths and illustrate real outcomes ([#54](https://github.com/AntelopeJS/dms-mailing/pull/54))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.6.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.5.1...v0.6.0)

### 🚀 Enhancements

- Declare templates and categories from code, import past sends ([#51](https://github.com/AntelopeJS/dms-mailing/pull/51))

### 📖 Documentation

- **mailing:** Align compatibility guidance for release 0.6 ([db420f0](https://github.com/AntelopeJS/dms-mailing/commit/db420f0))

### 📦 Build

- Install frontend development dependencies from the root ([#48](https://github.com/AntelopeJS/dms-mailing/pull/48))
- **mailing:** Align runtime with published interface 0.8 ([b7264a3](https://github.com/AntelopeJS/dms-mailing/commit/b7264a3))

### 🏡 Chore

- **release:** @antelopejs/interface-dms-mailing v0.8.0 ([7dc2dd6](https://github.com/AntelopeJS/dms-mailing/commit/7dc2dd6))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>
- Maxime Westhoven <maxime@altab.be>

## v0.5.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.5.0...v0.5.1)

### 🔥 Performance

- **editor:** Drag with SortableJS through useSortable instead of vuedraggable ([#43](https://github.com/AntelopeJS/dms-mailing/pull/43))

### 🩹 Fixes

- **deps:** Move to @antelopejs/core 1.15.2, @antelopejs/interface-core 0.2.3 and @antelopejs/interface-dms 0.7.1 ([#42](https://github.com/AntelopeJS/dms-mailing/pull/42))
- **templates:** Keep each slug to one template when creations race ([#44](https://github.com/AntelopeJS/dms-mailing/pull/44))

### 📖 Documentation

- Add user guide, screenshots and dms-mailing skill ([#39](https://github.com/AntelopeJS/dms-mailing/pull/39))
- Streamline agent guidance ([#45](https://github.com/AntelopeJS/dms-mailing/pull/45))
- Establish the mailing consumer reference ([#46](https://github.com/AntelopeJS/dms-mailing/pull/46))
- Make dense guide sections easier to scan ([#47](https://github.com/AntelopeJS/dms-mailing/pull/47))

### 🏡 Chore

- **release:** Prepare mailing interface 0.7.1 ([#49](https://github.com/AntelopeJS/dms-mailing/pull/49))
- **release:** @antelopejs/interface-dms-mailing v0.7.1 ([2ac536a](https://github.com/AntelopeJS/dms-mailing/commit/2ac536a))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>
- Alessandro Aloisio ([@alessaloisio](http://github.com/alessaloisio))

## v0.5.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.4.1...v0.5.0)

### 🚀 Enhancements

- ⚠️  Migrate to DMS 0.9 and renderer 0.6 ([#41](https://github.com/AntelopeJS/dms-mailing/pull/41))

#### ⚠️ Breaking Changes

- ⚠️  Migrate to DMS 0.9 and renderer 0.6 ([#41](https://github.com/AntelopeJS/dms-mailing/pull/41))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.4.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.4.0...v0.4.1)

### 🤖 CI

- Speed up pipeline ([#38](https://github.com/AntelopeJS/dms-mailing/pull/38))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.4.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.3.4...v0.4.0)

### 🚀 Enhancements

- ⚠️  Port the mailing module to DMS v2 and its redesign ([#34](https://github.com/AntelopeJS/dms-mailing/pull/34))

### 🩹 Fixes

- **frontend-vue:** Send null to clear a template category ([#32](https://github.com/AntelopeJS/dms-mailing/pull/32))

### 💅 Refactors

- Namespace the gallery display id as mailing:gallery ([#33](https://github.com/AntelopeJS/dms-mailing/pull/33))

### 📦 Build

- **deps:** Require @antelopejs/interface-dms-mailing 0.7 ([#36](https://github.com/AntelopeJS/dms-mailing/pull/36))

### 🏡 Chore

- **playground:** Open module source ranges ([#30](https://github.com/AntelopeJS/dms-mailing/pull/30))
- **release:** @antelopejs/interface-dms-mailing v0.7.0 ([a630cb8](https://github.com/AntelopeJS/dms-mailing/commit/a630cb8))

#### ⚠️ Breaking Changes

- ⚠️  Port the mailing module to DMS v2 and its redesign ([#34](https://github.com/AntelopeJS/dms-mailing/pull/34))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.3.4

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.3.3...v0.3.4)

### 🚀 Enhancements

- **frontend-vue:** Declare the @antelopejs/dms-frontend releases the layer supports ([#27](https://github.com/AntelopeJS/dms-mailing/pull/27))

### ❤️ Contributors

- Alessandro Aloisio

## v0.3.3

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.3.2...v0.3.3)

### 🩹 Fixes

- **deps:** Cap @antelopejs/interface-dms-mailing below the next minor and check interface ranges ([#29](https://github.com/AntelopeJS/dms-mailing/pull/29))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.3.2

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.3.1...v0.3.2)

### 🩹 Fixes

- **deps:** Relax @antelopejs/interface-database to >=0.1.7 <1.0.0 ([#26](https://github.com/AntelopeJS/dms-mailing/pull/26))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.3.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.3.0...v0.3.1)

### 🩹 Fixes

- **db:** Stop the mailing webhook from creating settings and key the settings row per tenant ([#24](https://github.com/AntelopeJS/dms-mailing/pull/24))

### 🏡 Chore

- Remove agent work reports ([#19](https://github.com/AntelopeJS/dms-mailing/pull/19))
- **release:** @antelopejs/interface-dms-mailing v0.5.0 ([#20](https://github.com/AntelopeJS/dms-mailing/pull/20))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.3.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.2.3...v0.3.0)

### 🩹 Fixes

- **playground:** Load dms before mailing ([#5](https://github.com/AntelopeJS/dms-mailing/pull/5))
- Route playground through public gateway ([#6](https://github.com/AntelopeJS/dms-mailing/pull/6))
- **playground:** Declare the interface packages the playground imports ([#9](https://github.com/AntelopeJS/dms-mailing/pull/9))

### 💅 Refactors

- **build:** Merge tsconfig.build.json into tsconfig.json ([#12](https://github.com/AntelopeJS/dms-mailing/pull/12))
- **package:** ⚠️  Drop moduleResolution node support and pack-based checks ([#15](https://github.com/AntelopeJS/dms-mailing/pull/15))
- **permissions:** ⚠️  Use the DMS default page permissions ([#17](https://github.com/AntelopeJS/dms-mailing/pull/17))

### 🏡 Chore

- Add orb playground setup ([#2](https://github.com/AntelopeJS/dms-mailing/pull/2))
- **playground:** Use dms frontend 0.2.1 ([#3](https://github.com/AntelopeJS/dms-mailing/pull/3))
- **agents:** Install Node 24 in setup script ([#7](https://github.com/AntelopeJS/dms-mailing/pull/7))
- Remove the generated frontend check ([#8](https://github.com/AntelopeJS/dms-mailing/pull/8))
- **playground:** Derive the api origin from config variables ([#10](https://github.com/AntelopeJS/dms-mailing/pull/10))
- **release:** @antelopejs/interface-dms-mailing v0.4.0 ([a35a2bf](https://github.com/AntelopeJS/dms-mailing/commit/a35a2bf))

### 🤖 CI

- **release:** Skip the npm auth pre-flight for trusted publishing ([#1](https://github.com/AntelopeJS/dms-mailing/pull/1))
- **release:** Release next from a dedicated branch and restore requireCommits ([#13](https://github.com/AntelopeJS/dms-mailing/pull/13))
- **release:** Reference the shared release workflows through v1 ([#14](https://github.com/AntelopeJS/dms-mailing/pull/14))

#### ⚠️ Breaking Changes

- **package:** ⚠️  Drop moduleResolution node support and pack-based checks ([#15](https://github.com/AntelopeJS/dms-mailing/pull/15))
- **permissions:** ⚠️  Use the DMS default page permissions ([#17](https://github.com/AntelopeJS/dms-mailing/pull/17))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.2.3

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/interface-v0.3.0...v0.2.3)

## v0.2.2

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.2.1...v0.2.2)

### 💅 Refactors

- **frontend:** Import the SDK through #dms/frontend-module ([#14](https://github.com/AntelopeJS/dms-mailing/pull/14))
- **frontend:** Import the SDK through #dms/frontend-module ([#15](https://github.com/AntelopeJS/dms-mailing/pull/15))

### 🏡 Chore

- Require @antelopejs/core 1.7 ([#13](https://github.com/AntelopeJS/dms-mailing/pull/13))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.2.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.2.0...v0.2.1)

## v0.2.0

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/v0.1.1...v0.2.0)

### 🩹 Fixes

- **release:** ⚠️  Publish with pnpm and depend on the interface by range ([#10](https://github.com/AntelopeJS/dms-mailing/pull/10))

#### ⚠️ Breaking Changes

- **release:** ⚠️  Publish with pnpm and depend on the interface by range ([#10](https://github.com/AntelopeJS/dms-mailing/pull/10))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.1.1

[compare changes](https://github.com/AntelopeJS/dms-mailing/compare/interface-v0.2.0...v0.1.1)

### 🏡 Chore

- **release:** Build the interface package before releasing the runtime ([#9](https://github.com/AntelopeJS/dms-mailing/pull/9))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>

## v0.1.0


### 🚀 Enhancements

- Scaffold the cms-mailing module ([371b252](https://github.com/AntelopeJS/dms-mailing/commit/371b252))
- **nuxt-layer:** Mailing pages, gallery display and detail drawers ([c284bc2](https://github.com/AntelopeJS/dms-mailing/commit/c284bc2))
- Mailing backend — data, engine, public interface and CMS pages ([d76fd5b](https://github.com/AntelopeJS/dms-mailing/commit/d76fd5b))
- **nuxt-layer:** Block editor and e-mail template ([03b6199](https://github.com/AntelopeJS/dms-mailing/commit/03b6199))
- Mailing integrations — automation, notifications, retention and realtime ([2b69a28](https://github.com/AntelopeJS/dms-mailing/commit/2b69a28))
- **mailing:** Locale badges on the cards, and KPIs that tell the truth ([565b1bb](https://github.com/AntelopeJS/dms-mailing/commit/565b1bb))
- **mailing:** Drop template versions, and a UX pass on the second review ([7d9d021](https://github.com/AntelopeJS/dms-mailing/commit/7d9d021))
- **mailing:** Editable categories, no invented presets, template settings in the editor ([248dbec](https://github.com/AntelopeJS/dms-mailing/commit/248dbec))
- Migrate Mailing frontend to Inertia ([#4](https://github.com/AntelopeJS/dms-mailing/pull/4))

### 🩹 Fixes

- Align the antelope modules on their current releases ([9a80590](https://github.com/AntelopeJS/dms-mailing/commit/9a80590))
- **mailing:** Wire the row actions, close the i18n gap and fix five layer bugs ([607bcf9](https://github.com/AntelopeJS/dms-mailing/commit/607bcf9))
- **mailing:** Apply the nine code-review findings ([6e7ee8b](https://github.com/AntelopeJS/dms-mailing/commit/6e7ee8b))
- **nuxt-layer:** Open the editor from the template drawer ([a283e5d](https://github.com/AntelopeJS/dms-mailing/commit/a283e5d))
- **ui:** Reopen the template selects and steady the detail drawer ([f0e80a5](https://github.com/AntelopeJS/dms-mailing/commit/f0e80a5))
- **metrics:** Count the current day and say what the provider cannot track ([b08da53](https://github.com/AntelopeJS/dms-mailing/commit/b08da53))
- **security:** Enforce the send permission and fail the webhook closed ([e53f239](https://github.com/AntelopeJS/dms-mailing/commit/e53f239))
- **editor:** Stop calling a variable unused the moment it is wired up ([fe1a391](https://github.com/AntelopeJS/dms-mailing/commit/fe1a391))
- Stop a hidden block blocking a send, and a failed save passing silently ([19b26c8](https://github.com/AntelopeJS/dms-mailing/commit/19b26c8))
- **retention:** Replace generic job lock with replay-safe retirement ([#1](https://github.com/AntelopeJS/dms-mailing/pull/1))
- **release:** Publish GitHub releases automatically ([#3](https://github.com/AntelopeJS/dms-mailing/pull/3))
- **release:** Install subproject dependencies ([#5](https://github.com/AntelopeJS/dms-mailing/pull/5))

### 💅 Refactors

- ⚠️  Drop segments and wire the automation module ([19c3553](https://github.com/AntelopeJS/dms-mailing/commit/19c3553))
- **config:** Declare the shared module versions once ([4d28704](https://github.com/AntelopeJS/dms-mailing/commit/4d28704))

### 📖 Documentation

- Describe the real module and keep the phase reports ([e1e907f](https://github.com/AntelopeJS/dms-mailing/commit/e1e907f))
- Keep the editor page investigation report ([2e64a14](https://github.com/AntelopeJS/dms-mailing/commit/2e64a14))
- Keep the locale badges and KPI audience report ([877f20b](https://github.com/AntelopeJS/dms-mailing/commit/877f20b))
- Keep the UX pass report ([6ee82c9](https://github.com/AntelopeJS/dms-mailing/commit/6ee82c9))
- Keep the categories and presets report ([b9d505e](https://github.com/AntelopeJS/dms-mailing/commit/b9d505e))

### 🏡 Chore

- Standardize CMS repository ([#2](https://github.com/AntelopeJS/dms-mailing/pull/2))

#### ⚠️ Breaking Changes

- ⚠️  Drop segments and wire the automation module ([19c3553](https://github.com/AntelopeJS/dms-mailing/commit/19c3553))

### ❤️ Contributors

- Antony Rizzitelli <rizzitelli.antony@pm.me>
- MrSociety404 <fabrice@altab.be>

