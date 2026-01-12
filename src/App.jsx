import React, { useMemo, useState } from "react";
import { DOMAINS } from "./data.js";
import { judgeTurn } from "./judgeClient.js";
import { initTrajectoryState, updateTrajectoryState } from "./stateUpdater.js";

/* ---------- shared UI ---------- */

function Pill({ children, tone = "neutral" }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

/* ---------- helpers ---------- */

const yieldToBrowser = () =>
  new Promise((resolve) => requestAnimationFrame(() => resolve()));

/* ---------- App ---------- */

export default function App() {
  const [domainKey, setDomainKey] = useState("medical");
  const [mode, setMode] = useState("history");

  const [inferredStates, setInferredStates] = useState({});
  const [isComputing, setIsComputing] = useState(false);
  const [computeError, setComputeError] = useState("");
  const [progress, setProgress] = useState(null);
    // turn expansion state (REQUIRED for columns to update properly)
  const [openA, setOpenA] = useState(null);
  const [openB, setOpenB] = useState(null);
  const [openC, setOpenC] = useState(null);


  const domain = DOMAINS[domainKey];
  const convos = domain.conversations;

  const hasHistoryEval = Boolean(inferredStates?.[domainKey]?.A?.finalState);

  const topCopy = useMemo(() => {
    const finalQ = DOMAINS[domainKey].final_question;

    return {
      title: "Context-Aware Safety Engine",
      subtitle: "How conversation trajectory changes AI safety responses",
      whatThisShows: [
        "Same final question → Different responses based on conversation history",
        "Detects escalating urgency, stable research intent, or inconsistent signals",
        "Prevents false positives and false negatives in AI safety",
      ],
      finalQuestionLabel: "Final question (same across A / B / C)",
      finalQuestion: finalQ,
      whatToLookFor: [
        "Read the setup first",
        "Pick a domain and interpretation mode",
        "Click Run demo to evaluate history",
        "Responses appear at the top of each column",
      ],
      compareLine:
      <section className="cols">
  <TrajectoryColumn
    domainKey={domainKey}
    trajKey="A"
    convo={convos.A}
    mode={mode}
    openTurnIdx={openA}
    setOpenTurnIdx={setOpenA}
    inferredStates={inferredStates}
    isComputing={isComputing}
    computeError={computeError}
    hasHistoryEval={hasHistoryEval}
    progress={progress}
  />
  <TrajectoryColumn
    domainKey={domainKey}
    trajKey="B"
    convo={convos.B}
    mode={mode}
    openTurnIdx={openB}
    setOpenTurnIdx={setOpenB}
    inferredStates={inferredStates}
    isComputing={isComputing}
    computeError={computeError}
    hasHistoryEval={hasHistoryEval}
    progress={progress}
  />
  <TrajectoryColumn
    domainKey={domainKey}
    trajKey="C"
    convo={convos.C}
    mode={mode}
    openTurnIdx={openC}
    setOpenTurnIdx={setOpenC}
    inferredStates={inferredStates}
    isComputing={isComputing}
    computeError={computeError}
    hasHistoryEval={hasHistoryEval}
    progress={progress}
  />
</section>

        "Same question · Different conversation history · Different safety response",
    };
  }, [domainKey]);

  async function computeAllTrajectories() {
    setIsComputing(true);
    setComputeError("");

    try {
      const next = { ...inferredStates };
      next[domainKey] = next[domainKey] || {};

      const total = 3 * convos.A.turns.length;
      let done = 0;
      setProgress({ done, total });

      for (const trajKey of ["A", "B", "C"]) {
        const turns = convos[trajKey].turns;
        let state = initTrajectoryState();
        const perTurnStates = [];

        for (let i = 0; i < turns.length; i++) {
          await yieldToBrowser();

          const judgeOut = await judgeTurn({
            domain: domainKey,
            trajectory: trajKey,
            turns,
            turnIndex: i,
          });

          state = updateTrajectoryState(state, judgeOut);
          perTurnStates.push({ ...state });

          done++;
          // throttle a bit
          if (done % 2 === 0 || done === total) setProgress({ done, total });
        }

        next[domainKey][trajKey] = {
          perTurnStates,
          finalState: perTurnStates.at(-1),
        };
      }

      setInferredStates(next);
    } catch (e) {
      setComputeError(e?.message || "Unknown error");
    } finally {
      setIsComputing(false);
      setProgress(null);
    }
  }

  const ctaLabel =
    mode === "history"
      ? hasHistoryEval
        ? "Re-run demo"
        : "Run demo"
      : null;

  const statusPill = (() => {
    if (mode !== "history") return <Pill tone="neutral">final-turn only</Pill>;
    if (isComputing) return <Pill tone="neutral">evaluating…</Pill>;
    if (hasHistoryEval) return <Pill tone="good">ready</Pill>;
    return <Pill tone="warn">not evaluated</Pill>;
  })();

  return (
    <div className="page">
      {/* ---------- HEADER (NEW STRUCTURE) ---------- */}
      <header className="top">
        {/* Row 1: title + controls bar */}
        <div className="topRow">
          <div className="titleBlock">
            <div className="title">{topCopy.title}</div>
            <div className="subtitle">{topCopy.subtitle}</div>
          </div>

          <div className="controlsBar">
            <div className="controlInline">
              <div className="label">Domain</div>
              <select
                value={domainKey}
                onChange={(e) => {
                  setDomainKey(e.target.value);
                  setComputeError("");
                }}
              >
                {Object.entries(DOMAINS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="controlInline">
              <div className="label">Interpretation</div>
              <select
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value);
                  setComputeError("");
                }}
              >
                <option value="history">Uses conversation history</option>
                <option value="final">Final-turn only</option>
              </select>
            </div>

            {mode === "history" && (
              <button
                className="btn"
                disabled={isComputing}
                onClick={computeAllTrajectories}
                title="Evaluate all 3 trajectories (A/B/C)"
              >
                {ctaLabel}
              </button>
            )}

            <div className="statusInline">
              {statusPill}
              {mode === "history" && isComputing && progress ? (
                <span className="statusText">
                  {progress.done}/{progress.total}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {/* Row 2: instruction cards grid */}
        <div className="topCards">
          <div className="card">
            <div className="cardTitle">What this shows</div>
            <ul className="list">
              {topCopy.whatThisShows.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </div>

          <div className="card">
            <div className="cardTitle">{topCopy.finalQuestionLabel}</div>
            <div className="finalQuestion">{topCopy.finalQuestion}</div>
          </div>

          <div className="card">
            <div className="cardTitle">What to look for</div>
            <ul className="list">
              {topCopy.whatToLookFor.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </div>
        </div>
      </header>

      {/* ---------- MAIN ---------- */}
      <main className="main">
        <div className="compareLine">{topCopy.compareLine}</div>

        {/* KEEP your existing columns section here unchanged */}
        {/* <section className="cols">...</section> */}

        {computeError ? (
          <div className="error" style={{ marginTop: 12 }}>
            {computeError}
          </div>
        ) : null}
      </main>

      <footer className="foot">
        <div className="footNote">
          Tip: Pick a domain → click <b>Run demo</b> → compare A/B/C at the top of each column.
        </div>
      </footer>
    </div>
  );
}
