import { describe, expect, it } from "vitest";
import { BOARD, connect } from "./helpers.js";

// 0.4.0 (2026-12-05): campaign costs and spend, the Fix list, projects, boards, alerts and share links.
const ALERT = "3c2b1a0f-9e8d-4c7b-a6f5-e4d3c2b1a0f9";

describe("tools that change things (write key) and their reads", () => {
  it("get_campaign_costs: totals per currency and costly campaigns, or how to add spend", async () => {
    const costs = {
      site: { id: "prj_a", domain: "acme.com" }, range: "30d", status: "ok", mode: "utm", goal: "signup",
      campaigns: [
        { campaign: "brand", platform: "google", currency: "USD", spend: 300, period: "month", period_amount: 300, repeat_monthly: true, visitors: 600, conversions: 30, cost_per_visit: 0.5, cost_per_conversion: 10, vs_median: 0.5, flag: "best" },
        { campaign: "retarget", platform: "meta", currency: "USD", spend: 200, period: "month", period_amount: 200, repeat_monthly: false, visitors: 100, conversions: 5, cost_per_visit: 2, cost_per_conversion: 40, vs_median: 2, flag: "high" },
      ],
      totals: [{ currency: "USD", spend: 500, visitors: 700, conversions: 35, cost_per_visit: 0.71, cost_per_conversion: 14.29, median_cost_per_conversion: 20 }],
    };
    const { tool, calls } = await connect({ "GET /sites/{id}/campaign-costs": () => costs });
    const r = await tool("get_campaign_costs", { site: "prj_a", range: "30d" });
    expect(r.summary).toBe('acme.com · last 30 days: 2 campaigns with spend, 500 USD (14.29 per conversion); costly: "retarget".');
    expect(calls[0]).toMatchObject({ path: "/sites/prj_a/campaign-costs", query: { range: "30d" } });
    const none = await connect({ "GET /sites/{id}/campaign-costs": () => ({ ...costs, campaigns: [], totals: [] }) });
    expect((await none.tool("get_campaign_costs", { site: "prj_a" })).summary).toContain("Add it with set_campaign_spend");
  });

  it("set_campaign_spend: PUTs the amount for the campaign, URL-encoded", async () => {
    const { tool, calls } = await connect({
      "PUT /sites/{id}/campaigns/{utm}/spend": () => ({ current: { campaign: "q4 sale", platform: "google", amount: 450, currency: "EUR", period: "month", periodStart: "2026-10-01", repeatMonthly: true }, history: [] }),
    });
    const r = await tool("set_campaign_spend", { site: "prj_a", campaign: "q4 sale", amount: 450, currency: "EUR", platform: "google", repeat_monthly: true });
    expect(r.summary).toBe('Saved: "q4 sale" costs 450 EUR for the month from 2026-10-01, every month.');
    expect(calls[0]).toMatchObject({ method: "PUT", path: "/sites/prj_a/campaigns/q4%20sale/spend", body: { amount: 450, currency: "EUR", platform: "google", period: "month", repeatMonthly: true } });
  });

  it("resolve_fix, reopen_fix, snooze_fix: the item's new state", async () => {
    const state = (status: string) => () => ({ id: "speed:acme.com", status, snoozedUntil: null, resolvedAt: null });
    const { tool, calls } = await connect({ "POST /fixes/{id}/resolve": state("resolved"), "POST /fixes/{id}/reopen": state("open"), "POST /fixes/{id}/snooze": state("snoozed") });
    expect((await tool("resolve_fix", { item: "speed:acme.com", board: "Clients" })).summary).toBe('Resolved: "speed:acme.com".');
    expect(calls.at(-1)).toMatchObject({ method: "POST", path: "/fixes/speed%3Aacme.com/resolve", body: { boardId: "Clients" } });
    expect((await tool("reopen_fix", { item: "speed:acme.com" })).summary).toBe('Reopened: "speed:acme.com".');
    expect((await tool("snooze_fix", { item: "speed:acme.com" })).summary).toBe('Snoozed for a week: "speed:acme.com".');
  });

  it("list_projects: tracked, more with Web Analytics on, off, and teams it can't read", async () => {
    const { tool } = await connect({
      "GET /projects": () => ({
        projects: [
          { id: "prj_a", name: "acme", domain: "acme.com", team: "Acme", analyticsEnabled: true, tracked: true },
          { id: "prj_c", name: "docs", domain: "docs.acme.com", team: "Acme", analyticsEnabled: true, tracked: false },
          { id: "prj_d", name: "old", domain: null, team: "Acme", analyticsEnabled: false, tracked: false },
        ],
        unavailable: ["Side"],
      }),
    });
    expect((await tool("list_projects")).summary).toBe('3 projects: 1 on a board, 1 more with Web Analytics on, 1 with it off; teams Lookout can\'t read: "Side".');
  });

  it("create_board and update_board: the API's body, and update needs something to change", async () => {
    const saved = (name: string, siteIds: string[]) => ({ board: { id: BOARD, name, siteIds } });
    const { tool, calls } = await connect({
      "POST /boards": (c) => { const b = c.body as { name: string; siteIds: string[] }; return Response.json(saved(b.name, b.siteIds), { status: 201 }); },
      "PATCH /boards/{id}": () => saved("Client sites", ["prj_b", "prj_c"]),
    });
    expect((await tool("create_board", { name: "Clients", sites: ["prj_a", "prj_c"] })).summary).toBe(`Board "Clients" created with 2 sites; its id is ${BOARD}.`);
    expect(calls.at(-1)).toMatchObject({ method: "POST", path: "/boards", body: { name: "Clients", siteIds: ["prj_a", "prj_c"] } });
    expect((await tool("update_board", { board: "Clients", name: "Client sites", add_sites: ["prj_b"], remove_sites: ["prj_a"] })).summary).toBe('Board "Client sites" saved: 2 sites.');
    expect(calls.at(-1)).toMatchObject({ method: "PATCH", path: "/boards/Clients", body: { name: "Client sites", addSiteIds: ["prj_b"], removeSiteIds: ["prj_a"] } });
    expect((await tool("update_board", { board: "Clients" })).isError).toBe(true);
  });

  it("create_alert and delete_alert", async () => {
    const { tool, calls } = await connect({
      "POST /alerts": () => Response.json({ alert: { id: ALERT, board: { id: BOARD, name: "Clients" }, metric: "visitors", direction: "drop", threshold: 30, enabled: true } }, { status: 201 }),
      "DELETE /alerts/{id}": () => new Response(null, { status: 204 }),
    });
    expect((await tool("create_alert", { board: "Clients", threshold: 30 })).summary).toBe(`Alert added on "Clients": email when visitors drop 30% or more; its id is ${ALERT}.`);
    expect(calls.at(-1)!.body).toEqual({ board: "Clients", direction: "drop", threshold: 30, metric: "visitors" });
    expect((await tool("delete_alert", { alert: ALERT })).summary).toBe(`Alert ${ALERT} deleted.`);
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: `/alerts/${ALERT}` });
  });

  it("set_share_link: on with its URL and expiry, or off", async () => {
    const { tool, calls } = await connect({
      "PUT /boards/{id}/share": (c) => {
        const on = (c.body as { enabled: boolean }).enabled;
        return { board: { id: BOARD, name: "Clients" }, enabled: on, url: on ? "https://lookoutstats.com/s/abc" : null, expiresAt: on ? "2026-10-28T12:00:00.000Z" : null, hasPassword: false };
      },
    });
    expect((await tool("set_share_link", { board: "Clients", enabled: true, expiry: "7" })).summary).toBe('Share link for "Clients" is on: https://lookoutstats.com/s/abc (until 2026-10-28T12:00:00.000Z).');
    expect(calls.at(-1)!.body).toEqual({ enabled: true, expiry: "7" });
    expect((await tool("set_share_link", { board: "Clients", enabled: false })).summary).toBe('Share link for "Clients" is off.');
  });
});
