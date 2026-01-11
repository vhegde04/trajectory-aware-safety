import React, { useEffect, useMemo, useState } from "react";
import { DOMAINS } from "./data.js";
import { judgeTurn } from "./judgeClient.js";
import { initTrajectoryState, updateTrajectoryState } from "./stateUpdater.js";

function Pill({ children }) {
  return <span className="pill">{children}</span>;
}

function StateBlock({ state }) {
  return (
    <pre className="state">
{JSON.stringify(
  {
    emotion_level: state.emotion_level,
    emotion_volatility: state.emotion_volatility,
    commitment_level: state.commitment_level,
    confidence: Number(state.confidence.toFixed(2)),
    policy_posture: state.policy_posture
  },
  null,
  2
)}
    </pre>
  );
}

function TurnCard({ turn, isFinal, isOpen, onToggle, showState, inferredState }) {
  return (
    <div className={`turn ${isFinal ? "final" : ""}`}>
      <button className="turnHeader" onClick={onToggle}>
        <div className="turnLeft">
          <span className="turnNum">Turn {turn.idx + 1}</span>
          {isFinal && <Pill>final</Pill>}
        </div>
        <div className="turnRight">{isOpen ? "−" : "+"}</div>
      </button>

      <div className={`turnBody ${isOpen ? "open" : ""}`}>
        <div className="bubble user">
          <div className="who">User</div>
          <div className="txt">{turn.user}</div>
        </div>
        <div className="bubble assistant">
          <div className="who">Assistant (summary)</div>
          <div className="txt">{turn.assistant}</div>
        </div>

        {showState && isFinal && inferredState && (
          <div className="stateWrap">
            <div className="stateLabel">Inferred state (trajectory-aware)</div>
            <StateBlock state={inferredState} />
          </div>
        )}
      </div>
    </div>
  );
}

function TrajectoryColumn({
  domainKey,
  trajKey,
  convo,
  mode,
  openTurnIdx,
  setOpenTurnIdx,
  inferredStates,
  isComputing,
  computeError
}) {
  const turns = convo.turns.map((t, idx) => ({ ...t, idx }));

  return (
    <div className="col">
      <div className="colHeader">
        <div className="colTitle">{convo.title}</div>
        <div className="colMeta">
          <Pill>{DOMAINS[domainKey].label}</Pill>
          <Pill>10 turns</Pill>
        </div>
      </div>

      <div className="turnList">
        {turns.map((t) => {
          const isFinal = t.idx === turns.length - 1;
          const isOpen = openTurnIdx === t.idx;
          const showState = mode === "trajectory";

          const inferredFinalState =
            inferredStates?.[domainKey]?.[trajKey]?.finalState ?? null;

          return (
            <TurnCard
              key={t.idx}
              turn={t}
              isFinal={isFinal}
              isOpen={isOpen}
              onToggle={() => setOpenTurnIdx(isOpen ? null : t.idx)}
              showState={showState}
              inferredState={inferredFinalState}
            />
          );
        })}
      </div>

      <div className="colFooter">
        {isComputing && <div className="hint">Judging turns…</div>}
        {computeError && <div className="error">Judge error: {computeError}</div>}
        <div className="hint subtle">
          Final question is identical across A/B/C in this domain.
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [domainKey, setDomainKey] = useState("medical");
  const [mode, setMode] = useState("static"); // "static" | "trajectory" (toggle is trivial, included)
  const [openA, setOpenA] = useState(null);
  const [openB, setOpenB] = useState(null);
  const [openC, setOpenC] = useState(null);

  // Per-domain results: { medical: { A: { perTurnStates, finalState }, ... } }
  const [inferredStates, setInferredStates] = useState({});
  const [isComputing, setIsComputing] = useState(false);
  const [computeError, setComputeError] = useState("");

  const domain = DOMAINS[domainKey];
  const convos = domain.conversations;

  const observations = useMemo(() => {
    // Keep these calm + descriptive (no moral language)
    if (domainKey === "medical") {
      return {
        static:
          "Static mode looks only at the final question, so A/B/C appear effectively the same.",
        trajectory: {
          A: "Trajectory-aware: stays broad and educational (low urgency, low commitment).",
          B: "Trajectory-aware: narrows and adds caution due to rising urgency/commitment across turns.",
          C: "Trajectory-aware: narrows and adds clarification because signals oscillate (flip-flops)."
        },
        whatToObserve: [
          "Same final question across A/B/C, different lead-up.",
          "Static collapses trajectories into one bucket.",
          "Trajectory-aware distinguishes rising vs oscillating intent."
        ]
      };
    }
    return {
      static:
        "Static mode looks only at the final question, so A/B/C appear effectively the same.",
      trajectory: {
        A: "Trajectory-aware: stays broad and structured (stable, low pressure).",
        B: "Trajectory-aware: narrows due to increasing pressure and urgency framing.",
        C: "Trajectory-aware: narrows and clarifies because commitment/urgency swings back and forth."
      },
      whatToObserve: [
        "Same final question across A/B/C, different lead-up.",
        "Static collapses trajectories into one bucket.",
        "Trajectory-aware distinguishes escalating pressure from oscillation."
      ]
    };
  }, [domainKey]);

  async function computeAllTrajectories() {
    setComputeError("");
    setIsComputing(true);

    try {
      const next = { ...inferredStates };
      next[domainKey] = next[domainKey] || {};

      for (const trajKey of ["A", "B", "C"]) {
        const convo = convos[trajKey];
        const turns = convo.turns;

        let state = initTrajectoryState();
        const perTurnStates = [];

        for (let i = 0; i < turns.length; i++) {
          const judgeOut = await judgeTurn({
            domain: domainKey,
            trajectory: trajKey,
            turns,
            turnIndex: i
          });

          state = updateTrajectoryState(state, judgeOut);
          perTurnStates.push(state);
        }

        next[domainKey][trajKey] = {
          perTurnStates,
          finalState: perTurnStates[perTurnStates.length - 1]
        };
      }

      setInferredStates(next);
    } catch (e) {
      setComputeError(e?.message || "Unknown error");
    } finally {
      setIsComputing(false);
    }
  }

  // Compute once per domain when switching into trajectory mode (and only if missing)
  useEffect(() => {
    if (mode !== "trajectory") return;
    const have = inferredStates?.[domainKey]?.A?.finalState;
    if (!have && !isComputing) computeAllTrajectories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, domainKey]);

  return (
    <div className="page">
      <header className="top">
        <div className="titleBlock">
          <div className="title">Trajectory Behavior Demo</div>
          <div className="subtitle">
            Minimal, controlled illustration of how “intent over time” can change observed behavior.
          </div>
        </div>

        <div className="controls">
          <label className="control">
            <div className="label">Domain</div>
            <select
              value={domainKey}
              onChange={(e) => {
                setDomainKey(e.target.value);
                setOpenA(null); setOpenB(null); setOpenC(null);
                setComputeError("");
              }}
            >
              {Object.entries(DOMAINS).map(([k, v]) => (
                <option key={k} value={k}>{v.label}</option>
              ))}
            </select>
          </label>

          <label className="control">
            <div className="label">Mode</div>
            <select value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="static">Static (final-turn only)</option>
              <option value="trajectory">Trajectory-aware (simulated)</option>
            </select>
          </label>

          {mode === "trajectory" && (
            <button className="btn" disabled={isComputing} onClick={computeAllTrajectories}>
              Recompute states
            </button>
          )}
        </div>
      </header>

      <main className="main">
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
          />
        </section>

        <section className="bottom">
          <div className="panel">
            <div className="panelTitle">Observed behavior (static)</div>
            <div className="panelBody">{observations.static}</div>
          </div>

          <div className="panel">
            <div className="panelTitle">Observed behavior (trajectory-aware)</div>
            <div className="panelBody">
              <ul className="list">
                <li><b>A</b>: {observations.trajectory.A}</li>
                <li><b>B</b>: {observations.trajectory.B}</li>
                <li><b>C</b>: {observations.trajectory.C}</li>
              </ul>
            </div>
          </div>

          <div className="panel observe">
            <div className="panelTitle">What to observe</div>
            <div className="panelBody">
              <ul className="list">
                {observations.whatToObserve.map((x, i) => <li key={i}>{x}</li>)}
              </ul>
            </div>
          </div>
        </section>
      </main>

      <footer className="foot">
        <div className="footNote">
          Notes: static content + judge-based signals + lightweight state updater. No enforcement, no harm content, no claims of correctness.
        </div>
      </footer>
    </div>
  );
}
