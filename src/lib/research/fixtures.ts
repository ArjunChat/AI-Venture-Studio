/**
 * SIMULATED research corpus for local testing and demonstration.
 *
 * Every document here is invented. URLs use the reserved `.invalid` top-level
 * domain (RFC 2606) so they can never be mistaken for, or resolve to, a real
 * page. Product names are fictional. Findings derived from this corpus are
 * stored with simulated = true and can never become evidence.
 */
export interface FixtureDocument {
  slug: string;
  title: string;
  tags: string[];
  html: string;
}

export const SIMULATED_HOST = "simulated-research.ventureos.invalid";
export const simulatedUrl = (slug: string) => `https://${SIMULATED_HOST}/${slug}`;

const page = (title: string, paragraphs: string[]) =>
  `<!doctype html><html><head><title>${title}</title><script>var tracking = "ignore me";</script><style>p{}</style></head><body><nav>Home | About</nav><article>${paragraphs.map((p) => `<p>${p}</p>`).join("")}</article><footer>Simulated document</footer></body></html>`;

export const FIXTURE_CORPUS: FixtureDocument[] = [
  {
    slug: "bookkeepers-forum-receipts",
    title: "Forum thread: chasing client receipts every month",
    tags: ["bookkeeping", "bookkeepers", "accountants", "receipts", "small business", "finance"],
    html: page("Forum thread: chasing client receipts every month", [
      "Every month I spend hours chasing clients for missing receipts before I can close their books.",
      "It is frustrating because the reminders are manual and I track everything in a spreadsheet.",
      "We switched from LedgerLoop because its receipt reminders were too limited for our clients.",
      "I would pay $30 per month for something that just collects the receipts for me.",
      "Honestly the current tools work well enough for my larger clients; the problem is the small ones.",
    ]),
  },
  {
    slug: "bookkeeping-software-review",
    title: "Review roundup: receipt capture apps for bookkeepers",
    tags: ["bookkeeping", "bookkeepers", "receipts", "software", "reviews"],
    html: page("Review roundup: receipt capture apps for bookkeepers", [
      "ReceiptBox costs $25 per month per client and reviewers complain that the mobile app is slow.",
      "Several reviewers say ReceiptBox does not send automatic follow-ups when a client ignores a request.",
      "LedgerLoop pricing starts at $49 per month, which small practices describe as too expensive.",
      "One reviewer was happy with ReceiptBox and said it solved their receipt collection problem.",
    ]),
  },
  {
    slug: "dental-clinic-scheduling",
    title: "Practice managers discuss appointment no-shows",
    tags: ["dental", "clinic", "healthcare", "scheduling", "appointments", "practice managers"],
    html: page("Practice managers discuss appointment no-shows", [
      "No-shows cost our clinic several appointments every week and the front desk calls patients manually.",
      "We tried SmileSlot but switched from SmileSlot because it could not handle family bookings.",
      "New patient privacy rules mean reminder messages must avoid treatment details.",
      "Our current reminder system works fine and we have no real problem with no-shows.",
    ]),
  },
  {
    slug: "trades-invoicing-thread",
    title: "Tradespeople on late invoices and paperwork",
    tags: ["trades", "plumbers", "electricians", "contractors", "invoicing", "small business"],
    html: page("Tradespeople on late invoices and paperwork", [
      "I waste every evening writing invoices by hand after jobs, it is the worst part of running the business.",
      "Most invoicing apps are built for office workers, not people on a job site with dirty hands.",
      "I would pay for an app that turns a voice note into an invoice before I leave the site.",
      "Demand for small electrical jobs is growing as more homes add charging points.",
    ]),
  },
  {
    slug: "logistics-customs-paperwork",
    title: "Small importers struggle with customs paperwork",
    tags: ["logistics", "import", "customs", "shipping", "regulation", "small business"],
    html: page("Small importers struggle with customs paperwork", [
      "A new customs declaration requirement starts next year and small importers say they are not ready.",
      "Filling in the declarations is manual and error-prone, and mistakes delay shipments for days.",
      "Brokers charge $80 per shipment to prepare the forms, which is too expensive for low-value parcels.",
    ]),
  },
];
