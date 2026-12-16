import { snowflake } from "@/lib/snowflake";

// Query Snowflake on every request (no build-time caching).
export const dynamic = "force-dynamic";

const TABLE = "SAR_TUTORIAL_DB.SALES.SALES_ORDERS";

type RegionRow = { REGION: string; ORDERS: string; REVENUE: string };

export default async function Home() {
  const { rows } = await snowflake().query<RegionRow>(`
    SELECT REGION, COUNT(*) AS ORDERS, ROUND(SUM(AMOUNT), 0) AS REVENUE
    FROM ${TABLE}
    GROUP BY REGION
    ORDER BY REVENUE DESC
  `);

  const totalRevenue = rows.reduce((sum, r) => sum + Number(r.REVENUE), 0);
  const totalOrders = rows.reduce((sum, r) => sum + Number(r.ORDERS), 0);
  const maxRevenue = Math.max(...rows.map((r) => Number(r.REVENUE)));
  const usd = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

  return (
    <main>
      <h1>Sales Pulse</h1>
      <p className="subtitle">Live from Snowflake, served by a serverless App Runtime app.</p>

      <section className="kpis">
        <div className="card">
          <span>Total revenue</span>
          <strong>{usd(totalRevenue)}</strong>
        </div>
        <div className="card">
          <span>Total orders</span>
          <strong>{totalOrders.toLocaleString()}</strong>
        </div>
      </section>

      <section className="card">
        <h2>Revenue by region</h2>
        {rows.map((r) => (
          <div key={r.REGION} className="bar-row">
            <span className="label">{r.REGION}</span>
            <div className="bar" style={{ width: `${(Number(r.REVENUE) / maxRevenue) * 100}%` }} />
            <span className="value">{usd(Number(r.REVENUE))}</span>
          </div>
        ))}
      </section>
    </main>
  );
}
