"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { ManagerOnly } from "@/components/AccessProvider";
import { Button, ErrorBanner, Field, inputClass, PageHeader } from "@/components/ui";

type Order = {
  id: number;
  employeeId: number;
  kind: string;
  caseId: string;
  payee: string;
  amount: number;
  percent: number;
};

export default function GarnishmentsPage() {
  return (
    <ManagerOnly>
      <GarnishmentsDesk />
    </ManagerOnly>
  );
}

function GarnishmentsDesk() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [employeeId, setEmployeeId] = useState("");
  const [kind, setKind] = useState("child_support");
  const [amount, setAmount] = useState("0");
  const [percent, setPercent] = useState("0");
  const [payee, setPayee] = useState("");
  const [caseId, setCaseId] = useState("");
  const [error, setError] = useState("");

  async function load() {
    const result = await api<{ orders: Order[] }>("/api/garnishments");
    setOrders(result.orders);
  }

  useEffect(() => {
    void load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not load garnishments."));
  }, []);

  return (
    <div className="grid gap-6">
      <PageHeader eyebrow="Payroll" title="Wage garnishments" description="Child support IWOs, tax levies, and creditor orders with CCPA disposable-income caps." />
      {error ? <ErrorBanner message={error} /> : null}
      <form
        className="grid gap-3 rounded-3xl border border-line bg-white p-5 md:grid-cols-2"
        onSubmit={(event) => {
          event.preventDefault();
          void api("/api/garnishments", {
            method: "POST",
            body: JSON.stringify({ employeeId: Number(employeeId), kind, amount: Number(amount), percent: Number(percent), payee, caseId }),
          })
            .then(() => load())
            .catch((err: unknown) => setError(err instanceof Error ? err.message : "Could not save the order."));
        }}
      >
        <Field label="Employee ID">
          <input className={inputClass} value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} />
        </Field>
        <Field label="Type">
          <select className={inputClass} value={kind} onChange={(event) => setKind(event.target.value)}>
            <option value="child_support">Child support IWO</option>
            <option value="tax_levy">Tax levy</option>
            <option value="creditor">Creditor garnishment</option>
            <option value="student_loan">Student loan</option>
            <option value="bankruptcy">Bankruptcy</option>
          </select>
        </Field>
        <Field label="Amount">
          <input className={inputClass} value={amount} onChange={(event) => setAmount(event.target.value)} />
        </Field>
        <Field label="Percent">
          <input className={inputClass} value={percent} onChange={(event) => setPercent(event.target.value)} />
        </Field>
        <Field label="Payee / SDU">
          <input className={inputClass} value={payee} onChange={(event) => setPayee(event.target.value)} />
        </Field>
        <Field label="Case ID">
          <input className={inputClass} value={caseId} onChange={(event) => setCaseId(event.target.value)} />
        </Field>
        <div className="md:col-span-2">
          <Button type="submit">Save order</Button>
        </div>
      </form>
      <ul className="grid gap-2">
        {orders.map((order) => (
          <li key={order.id} className="rounded-2xl border border-line bg-white px-4 py-3 text-sm">
            Employee {order.employeeId} · {order.kind} · {order.payee || "Payee pending"} · {order.caseId || "No case ID"} · ${order.amount.toFixed(2)} / {order.percent}%
          </li>
        ))}
      </ul>
    </div>
  );
}
