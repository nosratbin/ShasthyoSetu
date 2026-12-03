"use client";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Row = { name: string; free: number; occupied: number };

export function IcuChart({ data }: { data: Row[] }) {
  return (
    <div className="mt-4 h-[26rem] w-full" role="img" aria-label={data.map((d) => `${d.name}: ${d.free} free of ${d.free + d.occupied}`).join("; ")}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ left: 8, right: 16 }}>
          <CartesianGrid horizontal={false} stroke="#dce6e1" />
          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 14 }} />
          <YAxis type="category" dataKey="name" width={170} tick={{ fontSize: 14 }} />
          <Tooltip />
          <Legend wrapperStyle={{ fontSize: 15 }} formatter={(v) => <span style={{ color: "#14201a" }}>{v}</span>} />
          <Bar dataKey="free" name="Free" stackId="icu" fill="#006a4e" />
          <Bar dataKey="occupied" name="Occupied" stackId="icu" fill="#b9d3c6" />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
