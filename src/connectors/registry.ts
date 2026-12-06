import { MockEventsConnector, UnapprovedPlaceholderConnector } from "./providers/mock-events";
import type { SourceConnector } from "./types";

/**
 * Code-level connector registry. Being listed here does NOT authorize use —
 * the gateway still requires an approved `source_policies` row and the
 * FEATURE_EXTERNAL_CONNECTORS flag (ADR-0005).
 *
 * Real providers (xiaohongshu creator import, eventbrite, meetup, google-places, …)
 * are placeholders until terms, licensing and API access are verified.
 */
export function defaultConnectors(now?: () => Date): SourceConnector[] {
  return [
    new MockEventsConnector(now),
    new UnapprovedPlaceholderConnector("xiaohongshu", "小红书 (pending authorization)"),
    new UnapprovedPlaceholderConnector("eventbrite", "Eventbrite (pending authorization)"),
    new UnapprovedPlaceholderConnector("meetup", "Meetup (pending authorization)"),
    new UnapprovedPlaceholderConnector("google-places", "Google Places (pending authorization)"),
  ];
}
