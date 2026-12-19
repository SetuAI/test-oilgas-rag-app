# Financial RAG Agent — CFO workspace

An agentic RAG app for financial statements (built and demoed on an oil & gas company, but works with any workbook).

**Upload → Learn → Suggest → Build → Ask**

1. **Parse** – any `.xlsx` with line items as rows and periods as columns (P&L, balance sheet, cash flow, segment, operating data). Each row gets a formula key (e.g. `profit_before_tax`).
2. **Learn (RAG)** – every line item and note is chunked and embedded; the agent profiles the company (industry, units, highlights).
3. **Suggest** – the agent designs 10–12 widgets tailored to the business (scenario sliders, waterfalls, heatmaps, KPIs, donuts, trends). Every formula is validated against the data before it is shown.
4. **Build** – widgets are JSON specs rendered by a fixed component library, so the agent never writes UI code. Pin them to a CFO dashboard.
5. **Ask** – a tool-calling agent (`search_workbook`, `get_series`, `compute`, `build_widget`, `list_items`) answers questions with exact, cited numbers and live charts.

Plus a **Formula lab** (e.g. `(profit_before_tax + finance_costs + depreciation_depletion_and_amortisation) / revenue_from_operations * 100`) and a raw **Data** view.

## Stack
Next.js (App Router) · Vercel AI SDK · Vercel AI Gateway (Claude Sonnet for reasoning, OpenAI `text-embedding-3-small` for embeddings) · Recharts · SheetJS. Stateless: the workbook lives in the browser and is sent with each request.

## Run locally
```bash
npm install
vercel link && vercel env pull   # gets AI Gateway OIDC token; or set AI_GATEWAY_API_KEY in .env.local
npm run dev
```
Optional env: `CHAT_MODEL`, `EMBED_MODEL` (any AI Gateway model id).
