---
name: formal-dms-mailing
description: "Model-check with TLA+ how dms-mailing folds provider webhook events into a send (its status, opens and clicks, history rows and automation trigger), how the nightly retention deletes sends and their history, and how `ImportSends` writes a past send against both. Use when a change touches the webhook event handling, the send retention or the send import, when `test/formal.test.mjs` reports `webhook-events`, or to check a fix for one of its findings."
---

# Formal check of webhook events, retention and send import

`MailingEvents.tla` models every database call of `recordEmailEvent`, of the retention's `purgeSend` and `purgeOrphanEvents`, of `importSends` and of the event store's own retention as one step. TLC explores every order of those steps for webhook deliveries that arrive out of order, twice, at the same time or after a failed attempt, while a retention run deletes the send and an import writes it, once or retried. The status tables come from the code on each run, so a change to `RANK` reaches the model without an edit.

## Does the change touch it

`COVERS` in [`check.mjs`](check.mjs) lists the covered files. See what changed since the model last matched the code:

```bash
git diff 7d4411bb35ee115dfb111027017693c81a84f0b5..HEAD -- packages/dms-mailing/src/services/events.ts packages/dms-mailing/src/types/sends.ts packages/dms-mailing/src/db/models/sends.model.ts packages/dms-mailing/src/db/models/send-events.model.ts packages/dms-mailing/src/db/streams/send-events.stream.ts packages/dms-mailing/src/crons/retention.ts packages/dms-mailing/src/services/send-import.ts
```

Any change to a covered file breaks `ModelInSync`, which names the files. Read the change against the [coverage record](#coverage-record). A change to a function in it needs the model updated (see [Update the model](#update-the-model)) before the other rules mean anything. A change to the event types, `RANK`, `DEFERRABLE_STATUSES`, `COUNTERS`, `MAX_ACTIVITY_ATTEMPTS` or to the order of the `importOne` and `insertForActiveSends` calls of `importSends` needs no model edit, because `check.mjs` reads them on every run.

## Run

```bash
node .agents/skills/formal-dms-mailing/check.mjs        # every configuration, about 30 s
node .agents/skills/formal-dms-mailing/check.mjs race   # one configuration: fold, race, import or import-retry
```

Run it from the repository root after `pnpm install`. It uses `checkSpec` of `@antelopejs/tooling-configs/formal`. That is TLC 1.7.4, downloaded once into `~/.cache/antelopejs-formal` and checked against its SHA-256, run by `$JAVA`, a `java` on `PATH`, or the `eclipse-temurin:21-jre` Docker image. `pnpm test:repo` runs it as `test/formal.test.mjs`.

`check.mjs` first prints `ModelInSync`, then each configuration prints one line per rule:

- `holds A, B (N states)`. Every listed rule holds on every reachable state.
- `finding R: N states (recorded N)`. A recorded finding still breaks, with the same shortest counterexample length.
- `BROKEN R`. A rule recorded as holding breaks. Exit 1.
- `CHANGED R`. A finding breaks with a different shortest counterexample. Exit 1.
- `HOLDS R`. A recorded finding no longer breaks. Exit 1.

Exit 0 means every rule matches the record in `FINDINGS` of `check.mjs`. Exit 2 means TLC did not run, or `check.mjs` could not read a table from the code. The message names which.

## Rules

| Rule | Config | The rule | Harm when it breaks | Record |
| --- | --- | --- | --- | --- |
| `StatusFollowsEventTime` | fold | A send's status is what its accepted events give in the order the provider says they happened, whatever order the webhook delivers them in. | A delivered message shows `failed`, sits in the Problems tab, counts as a failure, and "send the failures again" mails the customer a second copy. | Finding, 9 states |
| `CountedOnce` | race, import | A provider event the webhook receives more than once, or that an import also carries, adds at most one to the send's opens or clicks, at most one history row of its own, and fires the automation trigger at most once. | Open and click counts are inflated and an automation on `mailing.email-event` runs twice. | Finding, 9 states in `race`, 6 in `import` |
| `RetentionSparesActiveSends` | race | Retention marks a send for deletion only if the webhook accepted no event for it since retention read it as inactive, and the webhook accepts no event into a send marked for deletion. | Retention deletes a send and its history while its recipient is engaging with it. | Holds |
| `ImportedTimelineComplete` | import, import-retry | An import that reported done and whose send is not being retired has its events, apart from those the event store dropped because they are past the retention. | The import reports success, the Overview counts the send's status and opens, and its timeline is empty for good. | Holds in `import`, finding in `import-retry`, 24 states |
| `ImportedEventsAttached` | import | An import that reported done has no event whose send does not exist. | The import reports success and its history rows wait for the next nightly orphan pass, which deletes them. | Finding, 12 states |
| `NoOrphanEvents` | race | Once a retention run that started with no webhook request in flight finishes, no history row of a deleted send is left, apart from those past the retention, which the event store drops the same night. | Event details (links clicked, user agents, bounce reasons) outlive the retention period the tenant set. | Holds |
| `TypeOK` | all | Every variable keeps its type. | A break is a modeling error, not a product bug. | Holds |
| `ModelInSync` | none | Every covered file still has the SHA-256 that `covered.json` recorded when the model was last read against the code. | The other rules describe code that is no longer there, so a passing run proves nothing about the change. | Holds |

## Findings

**`StatusFollowsEventTime`.** The provider defers a message (`failed`, `421 4.3.0`) and delivers it a minute later. The webhook receives `delivered` first, and `applyEvent` moves the send from `sent` to `delivered`. The deferral arrives next. `overridesStatus("delivered", "failed")` is true because `RANK.failed` is above `RANK.delivered`, and only a current status in `DEFERRABLE_STATUSES` gives way to a later sign of delivery. The send is stored `failed` with the deferral's reason, and `isProviderFailure` now selects it for `POST /sends/replay-failed`. In the order they happened, the same events give `delivered`. TLC's recorded shortest counterexample is the mirror case. `delivered` happened first and `failed` second, `failed` arrives first, and the send ends `delivered` where the events in time order give `failed`. Every pair of `failed` with `delivered`, `opened`, `clicked`, `unsubscribed` or `spam` depends on arrival order, because `overridesStatus` follows arrival order and never reads `event.at`. Emptying `DEFERRABLE_STATUSES` is not a fix on its own. `failed` and `bounced` share a rank, so the first to arrive would win. With no deferrable status and a distinct rank per event type, the rule holds on all 55,080 states.

**`CountedOnce`.** An `opened` event with an `eventId` reaches the webhook twice. Request 1 runs `isRepeatedEvent`, finds no stored row, and `recordActivity` writes `opens: 1`. Before request 1's `insertForActiveSend` appends the history row, request 2 runs `isRepeatedEvent`, finds no row either, and `recordActivity` writes `opens: 2`. Both append the same `_id` and date, so the event store keeps one row, and both run `publishEmailEvent`. An event store that shows a row a few seconds after its append leaves the same window to a request that starts after request 1 ended. The requests need not overlap. When request 1 fails after `recordActivity` (the history append throws, the process restarts, or `atomicMutation` answers `unknown` so `wasApplied` throws), the webhook answers 500, and the provider's retry finds no row and counts the event again. A run of the `race` model where the second request starts only after the first ended finds that path in 10 states.

**`CountedOnce`, import.** A provider event the webhook receives is also in the imported timeline. The webhook's `isRepeatedEvent` finds no send and goes on. `importOne` writes the send, whose counters already fold the imported event. The webhook's `acceptEmailActivity` finds the send now and `recordActivity` counts the event again: `opens: 2` for one open. A webhook that arrives after the send write and before the event writes finds no history row and records its own row beside the imported one. #159 accepted both windows when it moved the send write first.

**`ImportedEventsAttached`.** An old send is imported. `insertForActiveSends` reads the send and finds it active. Retention then retires and deletes the send before the append, so the events land with no send and the import answers `imported: 1`. The event store drops them as past the retention, or the next orphan pass does. #159 accepted this window too. Before #159 the import wrote events first, so a send could not be missing under them and this rule held.

**`ImportedTimelineComplete`.** Before #159 the import wrote events first: the orphan pass between the two writes deleted them, then the send was written, and the import reported success with a send and no events. The rule holds on the current order for one run of the import. It breaks when the caller retries the import of a send the retention deleted while a webhook was appending an event to it. That event is an orphan within the retention. `purgeOrphanEvents` has read the send (missing) and not yet run `deleteBySends` when the retry writes the send and its events. `deleteBySends` then wipes the history of a send that exists. The check and the delete of `purgeOrphanEvents` are two calls, and nothing ties them to the send's absence.

## Read a result

Read every result with the pstack `/statechart` skill, a passing one as well as a broken one. For a broken rule it tells the shortest path in plain words. For a passing run it draws how the send and the requests move between states. Write the model it reads into a folder:

```bash
node .agents/skills/formal-dms-mailing/check.mjs --model "$TMPDIR/webhook-events"
```

The folder holds `MailingEvents.tla`, the generated `MailingTables.tla`, `fold.cfg` and `race.cfg`. When a rule differs from its record, `check.mjs` also prints `TLC output kept in <dir>`, with TLC's full trace in `<dir>/<rule>.out`.

Tell a product bug from a modeling error by replaying the path against the code. Map each step to its call through the [coverage record](#coverage-record). If the code allows every step in that order, it is a bug. Report it with the path in the code's words, and leave the rule as it is. If one step cannot happen in the code, the model is wrong at that step. Fix the action so it does what the call does, and say in the commit which call it now matches. A broken `TypeOK` is always a modeling error.

## Update the model

1. List what changed in the covered files since the sync commit (command in [Does the change touch it](#does-the-change-touch-it)).
2. For each changed function in the coverage record, make its action do what the code now does, with one action per database call. A new call is a new action and a new `pc` value. Add its row to the coverage record.
3. Run the check. A fix of a finding prints `HOLDS`. Remove the rule from `FINDINGS` in `check.mjs` and from [Findings](#findings). A rule that breaks after an intended change becomes a finding only once you have replayed its path against the code. Add it to `FINDINGS` with TLC's state count and describe it in Findings.
4. Only once you have read every covered function against its action, run `node .agents/skills/formal-dms-mailing/check.mjs --sync` to record the covered files' digests in `covered.json`. Commit the code change first, then set the sync commit below to the last commit that changed a covered file (`git log -1 --format=%H --` with the covered paths), and commit `covered.json`, the model and this file together.

## Model

The `fold` configuration checks the order of distinct events. Two events, each of any of the nine webhook event types, are each delivered once, in any order and interleaving, to a send that starts `queued`, `sent`, `delivered`, `failed` or `bounced`. No request fails and retention does not run. TLC explores 55,080 states.

The `race` configuration checks duplicates and retention. One event of any type is delivered up to twice. The two requests interleave freely, and either can stop at any step and answer 500. Up to two retention runs can stop at any step too, and the send's last activity can age past the retention limit between runs. TLC explores 1,972,854 states.

The `import` configuration checks one run of an import, with the send written first or last as `send-import.ts` has it, against one webhook delivery of the imported event, a crash of any request, and up to two retention runs. The imported send is old, so retention may retire it. TLC explores 115,257 states. `import-retry` lets the caller run the import a second time after a failed or finished run and checks `ImportedTimelineComplete`: 643,436 states.

Assumptions, each a fact of the code at the sync commit:

- Each call is one atomic step: a read, an insert, an append, a `deleteBySends` purge, and an `atomicMutation` that compares `revision`.
- An appended event is readable at once. An event store may take a few seconds, which widens the window of `CountedOnce` and opens no other: the orphan pass that misses a row finds it the next night.
- `append` keeps one row for an `_id` and a date. `storedIdentityOf` gives an event the same ones on each delivery, so a webhook event has one row whatever the number of requests. An event with neither an id nor a date is outside the model.
- `expired` holds the rows dated before the retention limit. An imported event is expired when it is written, because the import is old, and every row of a send is once its activity has aged. The event store may drop them at any moment.
- Every write to a send goes through `atomicMutation` and sets a new `revision` (`data/sends-table.ts` is read-only), so an equal `revision` means an unchanged row.
- A provider's retry carries the same identity (`eventId`, or the same type, `at` and details), so `isSameEvent` matches its stored row. The model compares events by identity, not by fields.
- Events carry distinct provider times. Without `at`, the arrival time is the event's time, so the two orders cannot differ.
- One tenant and one send, so retention's page loops read one page.
- `recent` stands for `lastActivityAt` being after the run's limit. It ages only between runs, because a run fixes its limit when it starts and lasts far less than `logRetentionDays`.
- `suppressAfterEvent` and `publishEmailEvent` are one step that counts the trigger.
- Up to two retention runs overlap. The claim of `purgeTenant` lets one run a night per tenant start, so two overlapping runs over-approximate the code: a rule that holds with them holds with the claim. The claim's insert, `finish` and `dropBefore` touch only `mailing_retention_runs`, which no rule reads.

Left out:

- The route (`routes/events.ts`), with its secret, its parsing and the settings' test event.
- The erased recipients: `takesEvents` refusing their sends, and `clearErasedDetails`.
- The send's `error`, `stage`, `lastEventAt`, `isSoftBounce` and `provider` fields.
- `send.ts` (`record`, `aggregateResults` and `OUTCOME_SEVERITY`) and replays (`claimResolution`, `markReplayed`).
- The suppression list's contents, and several sends or tenants.
- An import of more than one event, and several sends in one call. The model has one imported event, which is the webhook's event 1, with the folded status and counter it gives, and one send.
- `templatesOf`, `getSettings` and `refreshTemplateAttention` of `importSends`.
- At-least-once delivery of the trigger. No rule checks it. A scratch invariant on the `race` model found the gap in 9 states. A request that fails between the history insert and `publishEmailEvent` leaves a row, so the retry is answered as a repeat and the trigger never fires.

## Coverage record

| Action in `MailingEvents.tla` | Code |
| --- | --- |
| `IsRepeatedEventReadsSend` | `services/events.ts` `isRepeatedEvent`: `getByProviderMessageId` |
| `IsRepeatedEventReadsHistory` | `isRepeatedEvent`: `SendEventModel.getBySend`, then `isSameEvent` |
| `AcceptEmailActivityReadsSend` | `acceptEmailActivity`: `getByProviderMessageId`, `isRetiring` check |
| `RecordActivity` | `acceptEmailActivity` attempt loop, `activityOf`, `applyEvent`, `overridesStatus`; `db/models/sends.model.ts` `recordActivity`: `atomicMutation` on `revision` |
| `InsertForActiveSendChecksSend` | `db/models/send-events.model.ts` `insertForActiveSends`: `SendModel.listByIds`, `takesEvents` |
| `InsertForActiveSendAppends` | `insertForActiveSends`: `append` under `storedIdentityOf` (`services/events.ts`) |
| `PublishEmailEvent` | `recordEmailEvent`: `suppressAfterEvent`, `publishEmailEvent`; the trigger payload's `isTest`, `at`, `source` and `deliveryId` (`eventDeliveryId`) are computed, and the origin is the running step's, else parsed from the send's `json_origin` (a corrupt one reads as no origin), and handed to the trigger and the suppression emit, no database call |
| `WebhookRequestFails` | any of the calls above throwing, so the route answers 500 |
| `RetentionStarts` | `crons/retention.ts` `purgeTenant` once its `RetentionRunModel.claim` of the tenant's night landed, `purgeInPages` |
| `ListOlderThan` | `sends.model.ts` `listOlderThan`, `canRetire` |
| `RetireReadsSnapshot` | `retire`: `getSnapshot`, `isInactive` |
| `RetireMutates` | `retire`: `atomicMutation` setting `isRetiring` |
| `RetireRereads` | `retire`: `get` after a lost mutation |
| `DeleteRetiredReadsSnapshot` | `sends.model.ts` `deleteRetired`: `getSnapshot` |
| `DeleteRetiredMutates` | `deleteRetired`: `atomicMutation` delete on `revision` |
| `PurgeOrphanEventsLists` | `retention.ts` `purgeOrphanEvents`: `listAfter` from the run's limit |
| `PurgeOrphanEventsReadsSend` | `purgeOrphanEvents`: `sends.listByIds` |
| `PurgeOrphanEventsDeletes` | `purgeOrphanEvents`: `deleteBySends` |
| `EventStoreAppliesRetention` | the event store applying `sendEventRetention` (`db/streams/send-events.stream.ts`) |
| `RetentionFails` | the job stopping at any step; the next run picks up `isRetiring` sends |
| `ActivityAges` | time passing beyond `logRetentionDays` between runs |
| `ImportStarts`, `ImportFails` | `services/send-import.ts` `importSends` writing a batch, a run stopping at any step; the caller's retry is a second `ImportStarts` |
| `ImportWritesSend` | `importOne`: `SendModel.insertImported` (`sends.model.ts`), the row it writes is `sendRow` over `foldEvents`; a duplicate key skips the write |
| `ImportChecksSend`, `ImportWritesEvents` | `importSends`: `SendEventModel.insertForActiveSends` (`send-events.model.ts`) over the `timelineOf` of the batch; an event stored before is kept |
| `ImportReports` | `importSends` counting `imported` or `skipped`; the rules are read here |
| `MailingTables.tla` | `services/events.ts` `RANK`, `DEFERRABLE_STATUSES`, `COUNTERS`, `MAX_ACTIVITY_ATTEMPTS`; `types/sends.ts` `SEND_EVENT_TYPES`; `services/send-import.ts` the order of the `importOne` and `insertForActiveSends` calls of `importSends`, read by `check.mjs` |

Sync commit: `7d4411bb35ee115dfb111027017693c81a84f0b5` (2026-12-22). At that commit, every function above was read against its action, and `covered.json` holds the digests of the covered files as they are there.
