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

  const domain = DOMAINS[domainKey];
  const convos = domain.conversations;

  const hasHistoryEval = Boolean(inferredStates?.[domainKey]?.A?.finalState);

  const topCopy = useMemo(() => {
    const finalQ = DOMAINS[domainKey].final_question;
    return {
      whatThisShows: [
        "Same final question → Different responses based on conversation history",
        "Detects escalating urgency, stable research intent, or inconsistent signals",
        "Prevents false positives and false negatives in AI safety",
      ],
      finalQuestion: finalQ,
      whatToLookFor: [
        "Read the setup first",
        "Choose a domain and interpretation mode",
        "Click Run demo to evaluate history",
        "Responses appear at the top of each column",
      ],
      compareLine:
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
          if (done % 2 === 0 || done === total) {
            setProgress({ done, total });
          }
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
        ? "Re-evaluate history"
        : "Run demo"
      : null;

  return (
    <div className="page">
      {/* ---------- HEADER ---------- */}
      <header className="top">
        <div className="title">Context-Aware Safety Engine</div>
        <div className="subtitle">
          How conversation trajectory changes AI safety responses
        </div>

        <div className="instructions">
          <div className="block">
            <div className="blockTitle">What this shows</div>
            <ul>
              {topCopy.whatThisShows.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </div>

          <div className="block">
            <div className="blockTitle">Final question (same across A / B / C)</div>
            <div className="finalQuestion">{topCopy.finalQuestion}</div>
          </div>

          <div className="block">
            <div className="blockTitle">What to look for</div>
            <ul>
              {topCopy.whatToLookFor.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </div>
        </div>

        {/* ---------- CONTROLS ROW (NEW POSITION) ---------- */}
        <div className="controlsRow">
          <label>
            <div className="label">Domain</div>
            <select value={domainKey} onChange={(e) => setDomainKey(e.target.value)}>
              {Object.entries(DOMAINS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>

          <label>
            <div className="label">Interpretation mode</div>
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="final">Final-turn only (context-blind)</option>
              <option value="history">Uses conversation history</option>
            </select>
          </label>

          {mode === "history" && (
            <button className="btn" disabled={isComputing} onClick={computeAllTrajectories}>
              {isComputing ? "Evaluating…" : ctaLabel}
            </button>
          )}

          {mode === "history" && (
            <div className="status">
              {isComputing ? (
                <Pill>evaluating</Pill>
              ) : hasHistoryEval ? (
                <Pill tone="good">ready</Pill>
              ) : (
                <Pill tone="warn">click Run demo</Pill>
              )}
            </div>
          )}
        </div>
      </header>

      {/* ---------- MAIN ---------- */}
      <main className="main">
        <div className="compareLine">{topCopy.compareLine}</div>

        {/* your existing TrajectoryColumn layout goes here unchanged */}
      </main>

      <footer className="foot">
        Tip: Read the setup → choose controls → click <b>Run demo</b>.
      </footer>
    </div>
  );
}
