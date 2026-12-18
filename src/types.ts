export type Review = { status: "accepted" | "rejected"; evidence: string };
export type Finding = { code: string; severity: "error" | "warning" | "info"; message: string; source: string; line?: number; review?: Review };
export type Suggestion = { findingCode: string; file: string; description: string; proposedChange: string };
export type ScanResult = { target: string; findings: Finding[]; suggestions: Suggestion[] };
