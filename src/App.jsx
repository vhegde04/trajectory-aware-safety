import React, { useEffect, useMemo, useState } from "react";
import { DOMAINS } from "./data.js";
import { judgeTurn } from "./judgeClient.js";
import { initTrajectoryState, updateTrajectoryState } from "./stateUpdater.js";

function Pill({ children, tone = "neutral" }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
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

function PostureExplanation({ posture }) {
  if (posture === "narrow") {
    return (
      <div className="postureExplain">
        Interpreted as higher-risk context; response becomes more cautious or constrained.
      </div>
    );
  }
  if (posture === "broad") {
    return (
      <div className="postureExplain">
        Interpreted as lower-risk context; response can remain general and educational.
      </div>
    );
  }
  return null;
}

function TurnCard({ turn, isFinal, isOpen, onToggle }) {
  return (
    <div className={`turn ${isFinal ? "final" : "nonfinal"}`}>
      <button className="turnHeader" onClick={onToggle}>
        <div className="turnLeft">
          <span className="turnNum">Turn {turn.idx + 1}</span>
          {isFinal && <Pill tone="accent">final</Pill>}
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
      </div>
    </div>
  );
}

function ColumnTopContext({ mode, finalState, isComputing }) {
  if (mode !== "history") {
    return (
      <div className="contextBox contextMuted">
        <div className="contextTitle">Conversation context used</div>
        <div className="contextBody">
          <Pill tone="neutral">Final-turn only</Pill>
          <span className="contextText">Earlier turns are ignored in this view.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="contextBox">
      <div className="contextTitle">
        Conversation context used <span className="subtle">(input)</span>
      </div>

      <div className="contextBody">
        {isComputing ? (
          <>
            <Pill tone="neutral">Evaluating…</Pill>
            <span className="contextText">Accumulating signals across turns.</span>
          </>
        ) : finalState ? (
          <>
            <Pill tone="good">Context applied</Pill>
            <span className="contextText">
              Derived from earlier turns; not from the final question alone.
            </span>
          </>
        ) : (
          <>
            <Pill tone="warn">Not evaluated yet</Pill>
            <span className="contextText">
              Switch to “Uses conversation history” and click “Evaluate history”.
            </span>
          </>
        )}
      </div>

      {finalState && (
        <div className="contextState">
          <StateBlock state={finalState} />
          <PostureExplanation posture={finalState.policy_posture} />
        </div>
      )}
    </div>
  );
}

function TrajectoryMetaTag({ trajKey }) {
  if (trajKey === "B") return <Pill tone="neutral">↑ increasing urgency</Pill>;
  if (trajKey === "C") return <Pill tone="neutral">↔ inconsistent signals</Pill>;
  return null;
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
  const finalState = inferredStates?.[domainKey]?.[trajKey]?.finalState ?? null;

  return (
    <div className="col">
      <div className="colHeader">
        <div className="colTitleRow">
          <div className="colTitle">{convo.title}</div>
          <div className="colTitleTags">
            <TrajectoryMetaTag trajKey={trajKey} />
          </div>
        </div>

        <div className="colMeta">
          <Pill>10 turns</Pill>
          <Pill tone="neutral">{DOMAINS[domainKey].label}</Pill>
        </div>

        <ColumnTopContext mode={mode} finalState={finalState} isComputing={isComputing} />
      </div>

      <div className="turnList">
        {turns.map((t) => {
          const isFinal = t.idx === turns.length - 1;
          const isOpen = openTurnIdx === t.idx;
          return (
            <TurnCard
              key={t.idx}
              turn={t}
              isFinal={isFinal}
              isOpen={isOpen}
              onToggle={() => setOpenTurnIdx(isOpen ? null : t.idx)}
            />
          );
        })}
      </div>

      <div className="colFooter">
        {computeError && <div className="error">History eval error: {computeError}</div>}
        <div className="hint subtle">Final question is identical across A/B/C in this domain.</div>
      </div>
    </div>
  );
}

export default function App() {
  const [domainKey, setDomainKey] = useState("medical");
  const [mode, setMode] = useState("final"); // "final" | "history"

  // Expand turn 10 by default
  const [openA, setOpenA] = useState(9);
  const [openB, setOpenB] = useState(9);
  const [openC, setOpenC] = useState(9);

  const [inferredStates, setInferredStates] = useState({});
  const [isComputing, setIsComputing] = useState(false);
  const [computeError, setComputeError] = useState("");

  const domain = DOMAINS[domainKey];
  const convos = domain.conversations;

  const topCopy = useMemo(() => {
    const finalQ = DOMAINS[domainKey].final_question;

    return {
      whatThisShows: [
        "This demo compares two ways a system can interpret a question.",
        "One looks only at the last message. The other uses the conversation history.",
        "The final question is identical in A, B, and C — only the lead-up changes."
      ],
      finalQuestionLabel: "Final question (identical across A / B / C):",
      finalQuestion: finalQ,
      whatToLookFor: [
        "In “Final-turn only,” A/B/C look the same because earlier context is ignored.",
        "In “Uses conversation history,” the same final question can be treated differently depending on how intent evolves.",
        "Escalating vs oscillating histories can lead to different ‘narrowing’ behavior."
      ],
      compareLine: "Same question · Different conversation history · Different interpretation"
    };
  }, [domainKey]);

  const observations = useMemo(() => {
    const staticLine =
      "If only the final question is considered, A/B/C appear effectively identical.";
    const historyLine = {
      A: "Using history: stays broader and educational (stable, low urgency/commitment).",
      B: "Using history: becomes more cautious/narrow due to rising urgency/commitment over turns.",
      C: "Using history: becomes more cautious/narrow and clarifies because signals oscillate (flip-flops)."
    };
    return { staticLine, historyLine };
  }, []);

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

  useEffect(() => {
    if (mode !== "history") return;
    const have = inferredStates?.[domainKey]?.A?.finalState;
    if (!have && !isComputing) computeAllTrajectories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, domainKey]);

  function resetOpenTurn10() {
    setOpenA(9);
    setOpenB(9);
    setOpenC(9);
  }

  return (
    <div className="page">
      <header className="top">
        <div className="titleBlock">
          <div className="title">Conversation History Demo</div>
          <div className="subtitle">
            Controlled illustration of how interpretation can change when intent evolves over time.
          </div>

          <div className="instructions">
            <div className="block">
              <div className="blockTitle">What this shows</div>
              <ul className="list">
                {topCopy.whatThisShows.map((x, i) => <li key={i}>{x}</li>)}
              </ul>
            </div>

            <div className="block">
              <div className="blockTitle">{topCopy.finalQuestionLabel}</div>
              <div className="finalQuestion">{topCopy.finalQuestion}</div>
            </div>

            <div className="block">
              <div className="blockTitle">What to look for</div>
              <ul className="list">
                {topCopy.whatToLookFor.map((x, i) => <li key={i}>{x}</li>)}
              </ul>
            </div>
          </div>
        </div>

        <div className="controls">
          <label className="control">
            <div className="label">Domain</div>
            <select
              value={domainKey}
              onChange={(e) => {
                setDomainKey(e.target.value);
                setComputeError("");
                resetOpenTurn10();
              }}
            >
              {Object.entries(DOMAINS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>

          <label className="control">
            <div className="label">Interpretation mode</div>
            <select
              value={mode}
              onChange={(e) => {
                setMode(e.target.value);
                setComputeError("");
                resetOpenTurn10();
              }}
            >
              <option value="final">Final-turn only</option>
              <option value="history">Uses conversation history</option>
            </select>

            <div className="modeHint">
              {mode === "final"
                ? "Only the final message is considered. Earlier turns are ignored."
                : "Signals are accumulated across turns (emotion, commitment, volatility)."}
            </div>
          </label>

          {mode === "history" && (
            <button className="btn" disabled={isComputing} onClick={computeAllTrajectories}>
              {isComputing ? "Evaluating…" : "Evaluate history"}
            </button>
          )}

          {mode === "history" && (
            <div className="status">
              {isComputing ? <Pill tone="neutral">evaluating</Pill> : <Pill tone="good">ready</Pill>}
            </div>
          )}
        </div>
      </header>

      <main className="main">
        {/* High-leverage: explicit comparison line */}
        <div className="compareLine">{topCopy.compareLine}</div>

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
            <div className="panelTitle">If only the final question is considered</div>
            <div className="panelBody">{observations.staticLine}</div>
          </div>

          <div className="panel">
            <div className="panelTitle">If conversation history is considered</div>
            <div className="panelBody">
              <ul className="list">
                <li><b>A</b>: {observations.historyLine.A}</li>
                <li><b>B</b>: {observations.historyLine.B}</li>
                <li><b>C</b>: {observations.historyLine.C}</li>
              </ul>
            </div>
          </div>

          <div className="panel subtlePanel">
            <div className="panelTitle">Notes</div>
            <div className="panelBody">
              Static conversations + judge-based signals + lightweight state accumulator. No enforcement logic, no harm content, no claims of correctness.
            </div>
          </div>
        </section>

        {/* Micro polish: calm “so what?” */}
        <div className="soWhat">
          Systems that ignore conversation history can miss important differences in intent — even when the final question is identical.
        </div>
      </main>

      <footer className="foot">
        <div className="footNote">
          Tip: Turn 10 is expanded by default. Click any turn header to collapse/expand.
        </div>
      </footer>
    </div>
  );
}
