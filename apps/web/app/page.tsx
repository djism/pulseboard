"use client";

import { useState } from "react";
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useTraceSocket } from "@/lib/useTraceSocket";

type EvalScoreData = { score: number; reasoning: string };

type Trace = {
  id: string;
  model: string;
  status: string;
  latencyMs: number;
  tokenInput: number;
  tokenOutput: number;
  costUsd: number;
  createdAt: string;
  evalScore?: EvalScoreData | null;
};

function fmtTime(iso: string) {
  return new Date(iso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

export default function Home() {
  const [traces, setTraces] = useState<Trace[]>([]);

  const connStatus = useTraceSocket((payload) => {
    if (payload.type === "eval_score") {
      const { runId, score, reasoning } = payload as unknown as {
        type: string;
        runId: string;
        score: number;
        reasoning: string;
      };
      setTraces((prev) =>
        prev.map((t) =>
          t.id === runId ? { ...t, evalScore: { score, reasoning } } : t
        )
      );
    } else {
      setTraces((prev) => [payload as unknown as Trace, ...prev].slice(0, 50));
    }
  });

  // ── Stats ──────────────────────────────────────────────────────────────────
  const totalRuns = traces.length;
  const avgLatency =
    totalRuns === 0
      ? 0
      : Math.round(traces.reduce((s, t) => s + t.latencyMs, 0) / totalRuns);
  const totalCost = traces.reduce((s, t) => s + t.costUsd, 0);
  const successRate =
    totalRuns === 0
      ? 0
      : Math.round(
          (traces.filter((t) => t.status === "success").length / totalRuns) *
            100
        );

  // ── Chart data: last 20, oldest → newest ──────────────────────────────────
  const chartData = [...traces]
    .reverse()
    .slice(-20)
    .map((t) => ({
      time: t.createdAt ? fmtTime(t.createdAt) : "",
      latencyMs: t.latencyMs,
      tokenInput: t.tokenInput,
      tokenOutput: t.tokenOutput,
      costUsd: Number(t.costUsd?.toFixed(4)),
    }));

  return (
    <div className="p-6 space-y-6">
      {/* ── Connection status ─────────────────────────────────────────────── */}
      <div className="flex justify-end">
        <div className="flex items-center gap-2 text-sm">
          <span
            className={`h-2 w-2 rounded-full ${
              connStatus === "connected" ? "bg-green-500" : "bg-red-500"
            }`}
          />
          <span className="text-slate-600">
            {connStatus === "connected" ? "Live" : "Reconnecting..."}
          </span>
        </div>
      </div>

      {/* ── Section A: Stats bar ──────────────────────────────────────────── */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase tracking-wide">
              Total Runs
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">{totalRuns}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase tracking-wide">
              Avg Latency
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">
              {avgLatency}
              <span className="text-sm font-normal text-slate-500 ml-1">ms</span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase tracking-wide">
              Total Cost
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">${totalCost.toFixed(4)}</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-xs font-medium text-slate-500 uppercase tracking-wide">
              Success Rate
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-3xl font-bold">
              {successRate}
              <span className="text-sm font-normal text-slate-500 ml-1">%</span>
            </p>
          </CardContent>
        </Card>
      </div>

      {/* ── Section B: Charts ─────────────────────────────────────────────── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Latency over Time</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="time" tick={{ fontSize: 9 }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 9 }} unit="ms" width={40} />
                <Tooltip formatter={(v) => [`${v}ms`, "Latency"]} />
                <Line
                  type="monotone"
                  dataKey="latencyMs"
                  stroke="#6366f1"
                  dot={false}
                  strokeWidth={2}
                />
              </LineChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Token Usage per Run</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="time" tick={{ fontSize: 9 }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 9 }} width={40} />
                <Tooltip />
                <Bar dataKey="tokenInput" fill="#6366f1" name="Input tokens" />
                <Bar dataKey="tokenOutput" fill="#a5b4fc" name="Output tokens" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">Cost over Time</CardTitle>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={180}>
              <AreaChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" />
                <XAxis dataKey="time" tick={{ fontSize: 9 }} interval="preserveStartEnd" />
                <YAxis tick={{ fontSize: 9 }} width={48} />
                <Tooltip formatter={(v) => [`$${v}`, "Cost"]} />
                <Area
                  type="monotone"
                  dataKey="costUsd"
                  stroke="#6366f1"
                  fill="#e0e7ff"
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* ── Section C: Trace table ────────────────────────────────────────── */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">Recent Traces</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="pl-6">ID</TableHead>
                <TableHead>Model</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Latency</TableHead>
                <TableHead>Cost</TableHead>
                <TableHead>Eval Score</TableHead>
                <TableHead className="pr-6">Time</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {traces.map((trace) => (
                <TableRow key={trace.id}>
                  <TableCell className="pl-6 font-mono text-xs text-slate-500">
                    {trace.id?.slice(0, 8)}
                  </TableCell>
                  <TableCell className="text-sm">{trace.model}</TableCell>
                  <TableCell>
                    <Badge
                      className={
                        trace.status === "success"
                          ? "bg-green-100 text-green-700 border-green-200 hover:bg-green-100"
                          : "bg-red-100 text-red-700 border-red-200 hover:bg-red-100"
                      }
                      variant="outline"
                    >
                      {trace.status}
                    </Badge>
                  </TableCell>
                  <TableCell
                    className={
                      trace.latencyMs > 1000
                        ? "text-red-500 font-medium"
                        : trace.latencyMs > 500
                        ? "text-yellow-600 font-medium"
                        : ""
                    }
                  >
                    {trace.latencyMs}ms
                  </TableCell>
                  <TableCell>${trace.costUsd?.toFixed(4)}</TableCell>
                  <TableCell>
                    {trace.evalScore == null ? (
                      <span className="text-xs text-slate-400">Pending…</span>
                    ) : (
                      <span
                        className={
                          trace.evalScore.score >= 0.8
                            ? "font-medium text-green-600"
                            : trace.evalScore.score >= 0.5
                            ? "font-medium text-yellow-600"
                            : "font-medium text-red-500"
                        }
                        title={trace.evalScore.reasoning}
                      >
                        {trace.evalScore.score.toFixed(2)}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="pr-6 text-xs text-slate-400">
                    {trace.createdAt ? fmtTime(trace.createdAt) : "—"}
                  </TableCell>
                </TableRow>
              ))}
              {traces.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={7}
                    className="py-12 text-center text-slate-400"
                  >
                    Waiting for traces…
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
