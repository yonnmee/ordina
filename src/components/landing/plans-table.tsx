"use client";

import { useState } from "react";
import { COVERAGE, PLANS } from "@/lib/plans";
import { cx } from "../base";
import { Soon } from "./pieces";

const CELL = "border-b border-slate-200 px-4 py-4 align-top";

/** Comparación: la tabla completa en computadora; en celular y tableta, un plan a la vez. */
export function PlansTable() {
  const [shown, setShown] = useState(PLANS.findIndex((p) => p.recommended));
  return (
    <div id="comparar" className="mt-16 scroll-mt-26 sm:mt-20">
      <h3 className="text-[1.5rem] leading-tight font-extrabold tracking-tight sm:text-[1.875rem]">Compara los 4 planes</h3>
      <div role="group" aria-label="Elige el plan que quieres ver" className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4 lg:hidden">
        {PLANS.map((p, i) => (
          <button
            key={p.name}
            type="button"
            aria-pressed={shown === i}
            onClick={() => setShown(i)}
            className={cx("min-h-12 rounded-[0.75rem] border px-2 font-semibold", shown === i ? "border-pos-brand bg-pos-brand text-white" : "border-slate-300 bg-white")}
          >
            {p.name}
          </button>
        ))}
      </div>
      <table className="mt-5 w-full table-fixed border-collapse text-left text-[0.9375rem] leading-snug">
        <thead className="max-lg:hidden">
          <tr className="bg-transparent">
            <th scope="col" className={cx(CELL, "w-[18%] pl-0 text-[1rem]")}>Qué incluye</th>
            {PLANS.map((p) => (
              <th key={p.name} scope="col" className={cx(CELL, "text-[1rem]", p.recommended && "rounded-t-2xl bg-sky-100/60")}>{p.name}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {COVERAGE.map((row) => (
            <tr key={row.feature}>
              <th scope="row" className={cx(CELL, "pl-0 font-bold")}>
                {row.feature} {row.soon && <Soon />}
              </th>
              {row.cells.map((c, i) => (
                <td key={PLANS[i].name} className={cx(CELL, "text-slate-600 max-lg:pr-0", PLANS[i].recommended && "lg:bg-sky-100/60", shown !== i && "max-lg:hidden")}>
                  {c.strong && <b className="font-bold text-slate-900">{c.strong}</b>}
                  {c.rest}
                  {c.soon && <> {c.soon}: <Soon /></>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
