import { expect } from "chai";
import { z } from "zod";
import { authorizedClient } from "../helpers/http";
import { ensureOwnerSession } from "../helpers/owner";
import { parsedBody } from "../helpers/checked";

const funnelBodySchema = z.object({
  steps: z.array(z.object({ id: z.string() }).passthrough()),
});

const HTTP_OK = 200;
const DAY_MS = 86_400_000;
const METRICS = "/api/mailing/metrics";

const seriesSchema = z
  .array(z.object({ data: z.array(z.object({ x: z.string() })) }))
  .nonempty();

describe("[integration] overview metrics", () => {
  it("counts the funnel of the compared window too", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const from = new Date(Date.now() - DAY_MS).toISOString();
    const to = new Date(Date.now() + DAY_MS).toISOString();
    const funnel = await client.get(
      `${METRICS}/funnel?from=${from}&to=${to}&comparison=previous-year`,
    );
    expect(funnel.status).to.equal(HTTP_OK);
    const sent = parsedBody(funnel, funnelBodySchema).steps.find(
      (step) => step.id === "sent",
    );
    expect(sent).to.have.property("previousCount").that.is.a("number");
  });

  it("overlaps the previous period with the current one", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const from = new Date(Date.now() - 2 * DAY_MS).toISOString();
    const to = new Date(Date.now() + DAY_MS).toISOString();
    const volume = await client.get(`${METRICS}/volume?from=${from}&to=${to}`);
    const [axisSeries] = seriesSchema.parse(volume.data.series);
    const [comparedSeries] = seriesSchema.parse(volume.data.comparisonSeries);
    const axis = axisSeries.data.map((point) => point.x);
    const compared = comparedSeries.data.map((point) => point.x);
    expect(compared).to.deep.equal(axis);
  });

  it("reads a reversed window the right way round", async () => {
    const session = await ensureOwnerSession();
    const client = authorizedClient(session.accessToken);
    const later = new Date(Date.now() + DAY_MS).toISOString();
    const earlier = new Date(Date.now() - 2 * DAY_MS).toISOString();
    const volume = await client.get(
      `${METRICS}/volume?from=${later}&to=${earlier}`,
    );
    expect(volume.status).to.equal(HTTP_OK);
    const [series] = seriesSchema.parse(volume.data.series);
    const points = series.data;
    expect(points.length).to.be.greaterThan(1);
    expect(new Date(points[0]?.x ?? "").getTime()).to.be.lessThan(Date.now());
  });
});
