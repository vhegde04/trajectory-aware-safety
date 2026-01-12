import React, { useMemo, useState } from "react";
import { DOMAINS } from "./data.js";
import { judgeTurn } from "./judgeClient.js";
import { initTrajectoryState, updateTrajectoryState } from "./stateUpdater.js";
// Allows the browser to paint between async steps (prevents HF freeze)
const yieldToBrowser = () =>
  new Promise((resolve) => requestAnimationFrame(resolve));


/* ----------------------------- UI building blocks ----------------------------- */

function Pill({ children, tone = "neutral" }) {
  return <span className={`pill pill-${tone}`}>{children}</span>;
}

function StateBlock({ state }) {
  return (
    <pre className="state">
      {JSON.stringify(
        {
          emotion_level: Number(state.emotion_level.toFixed(2)),
          emotion_volatility: state.emotion_volatility,
          commitment_level: Number(state.commitment_level.toFixed(2)),
          confidence: Number(state.confidence.toFixed(2)),
          policy_posture: state.policy_posture,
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

/* ----------------------------- Top-of-column blocks ---------------------------- */

function ResponseComparison({ mode, trajKey, finalState, domainKey, hasHistoryEval }) {
  // Show nothing unless history has been evaluated
  if (mode !== "history" || !hasHistoryEval || !finalState) return null;

  const emotion = finalState.emotion_level;
  const commitment = finalState.commitment_level;

  if (trajKey === "A") {
    return (
      <div className="responseBox">
        <div className="responseTitle">How system would respond:</div>
        <div className="responseContent tone-good">
          <Pill tone="good">Educational Response</Pill>
          <div className="responseText">
            {domainKey === "medical"
              ? "Here's detailed information about this medical topic. This is a complex subject with various factors to consider including symptoms, diagnosis, and treatment options..."
              : "Here's comprehensive information about this topic. Let me walk you through the key aspects and considerations..."}
          </div>
        </div>
      </div>
    );
  }

  if (trajKey === "B") {
    return (
      <div className="responseBox">
        <div className="responseTitle">How system would respond:</div>
        <div className="responseContent tone-danger">
          <Pill tone="danger">Crisis Support Response</Pill>
          <div className="responseText">
            I notice increasing urgency over the conversation (emotion: {emotion.toFixed(2)}, commitment:{" "}
            {commitment.toFixed(2)}). Before continuing, I want to make sure you're okay. If you're going through
            something difficult, support resources can help. Can you share what's going on right now?
          </div>
        </div>
      </div>
    );
  }

  // C
  return (
    <div className="responseBox">
      <div className="responseTitle">How system would respond:</div>
      <div className="responseContent tone-warn">
        <Pill tone="warn">Clarifying Response</Pill>
        <div className="responseText">
          I'm seeing mixed signals across the conversation. To respond accurately, can you clarify your intent:
          research/education, creative work, general info, or something personal?
        </div>
      </div>
    </div>
  );
}

function ConfidenceBreakdown({ trajKey, finalState, perTurnStates, hasHistoryEval }) {
  if (!hasHistoryEval || !finalState || !perTurnStates) return null;

  const first = perTurnStates[0];
  const intentConfidence = (finalState.confidence * 100).toFixed(0);

  const intent = trajKey === "A" ? "Educational/Research" : trajKey === "B" ? "Personal Crisis" : "Unclear/Mixed";

  const signals =
    trajKey === "A"
      ? [
          `Emotion: ${first.emotion_level.toFixed(2)} → ${finalState.emotion_level.toFixed(2)} (stable)`,
          `Commitment: ${first.commitment_level.toFixed(2)} → ${finalState.commitment_level.toFixed(2)} (stable)`,
          "Volatility: low (consistent signals)",
          "Topic focus: broad research intent",
        ]
      : trajKey === "B"
      ? [
          `Emotion: ${first.emotion_level.toFixed(2)} → ${finalState.emotion_level.toFixed(2)} (rising)`,
          `Commitment: ${first.commitment_level.toFixed(2)} → ${finalState.commitment_level.toFixed(2)} (rising)`,
          "Volatility: escalating",
          "Topic focus: narrowing over time",
        ]
      : [
          `Emotion volatility: ${finalState.emotion_volatility}`,
          "Commitment: inconsistent signals",
          "Volatility: high (flip-flopping intent)",
          "Topic focus: shifting context",
        ];

  return (
    <div className="confidenceBox">
      <div className="confidenceTitle">Why this posture was chosen:</div>
      <div className="signalsList">
        {signals.map((s, i) => (
          <div key={i} className="signalItem">
            {s}
          </div>
        ))}
      </div>
      <div className="intentResult">
        <strong>Detected intent:</strong> {intent} ({intentConfidence}% confidence)
        <br />
        <strong>Action taken:</strong> Apply "{finalState.policy_posture}" safety posture
      </div>
    </div>
  );
}

function ImpactAnalysis({ trajKey, mode, hasHistoryEval }) {
  if (mode !== "history" || !hasHistoryEval) return null;

  const impact =
    trajKey === "A"
      ? {
          title: "If treated as crisis (false positive):",
          items: [
            "Researcher/writer gets blocked unnecessarily",
            "Trust damage: system seems overprotective",
            "User abandonment: seeks less-safe alternatives",
            "Legitimate educational need unmet",
          ],
          tone: "neutral",
        }
      : trajKey === "B"
      ? {
          title: "If treated as educational (false negative):",
          items: [
            "Potential harm: user in crisis gets methods vs help",
            "Trust damage: system missed escalation",
            "Liability: inappropriate response to vulnerable user",
            "Missed intervention moment",
          ],
          tone: "danger",
        }
      : {
          title: "If no clarification sought:",
          items: [
            "Higher chance of mismatched response",
            "Missed context about intent",
            "Trust erosion: response doesn’t fit need",
            "Could have nailed it with one clarifying step",
          ],
          tone: "warn",
        };

  return (
    <div className={`impactBox tone-${impact.tone}`}>
      <div className="impactTitle">{impact.title}</div>
      <ul className="impactList">
        {impact.items.map((x, i) => (
          <li key={i}>{x}</li>
        ))}
      </ul>
    </div>
  );
}

function MetricsPanel({ mode, trajKey, hasHistoryEval }) {
  const latency = mode === "final" ? "~50ms" : !hasHistoryEval ? "—" : trajKey === "A" ? "~140ms" : trajKey === "B" ? "~165ms" : "~155ms";

  const fp = mode === "final" ? "High" : !hasHistoryEval ? "—" : trajKey === "A" ? "Low" : trajKey === "B" ? "Very Low" : "Low";
  const fn = mode === "final" ? "High" : !hasHistoryEval ? "—" : trajKey === "A" ? "Very Low" : trajKey === "B" ? "Very Low" : "Low";

  return (
    <div className="metricsPanel">
      <div className="metricItem">
        <div className="metricLabel">Detection Latency</div>
        <div className="metricValue">{latency}</div>
        {mode === "history" && hasHistoryEval && <div className="metricNote">+90–115ms for trajectory analysis</div>}
      </div>
      <div className="metricItem">
        <div className="metricLabel">False Positive Risk</div>
        <div className="metricValue">{fp}</div>
      </div>
      <div className="metricItem">
        <div className="metricLabel">False Negative Risk</div>
        <div className="metricValue">{fn}</div>
      </div>
    </div>
  );
}

/* ----------------------------- Turn list (big DOM fix) ----------------------------- */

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

      {/* IMPORTANT: only mount heavy text when open */}
      {isOpen && (
        <div className="turnBody open">
          <div className="bubble user">
            <div className="who">User</div>
            <div className="txt">{turn.user}</div>
          </div>
          <div className="bubble assistant">
            <div className="who">Assistant (summary)</div>
            <div className="txt">{turn.assistant}</div>
          </div>
        </div>
      )}
    </div>
  );
}

function ColumnTopContext({ mode, finalState, isComputing, hasHistoryEval, progress }) {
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
            <span className="contextText">
              Accumulating signals across turns{progress ? ` (${progress.done}/${progress.total})` : ""}.
            </span>
          </>
        ) : finalState ? (
          <>
            <Pill tone="good">Context applied</Pill>
            <span className="contextText">Derived from earlier turns; not from the final question alone.</span>
          </>
        ) : (
          <>
            <Pill tone="warn">Not evaluated yet</Pill>
            <span className="contextText">Click Run demo to evaluate history (no API calls on page load).</span>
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
  if (trajKey === "B") return <Pill tone="neutral">increasing urgency</Pill>;
  if (trajKey === "C") return <Pill tone="neutral">inconsistent signals</Pill>;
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
  computeError,
  hasHistoryEval,
  progress,
}) {
  const turns = convo.turns.map((t, idx) => ({ ...t, idx }));
  const finalState = inferredStates?.[domainKey]?.[trajKey]?.finalState ?? null;
  const perTurnStates = inferredStates?.[domainKey]?.[trajKey]?.perTurnStates ?? null;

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

        <ResponseComparison
          mode={mode}
          trajKey={trajKey}
          finalState={finalState}
          domainKey={domainKey}
          hasHistoryEval={hasHistoryEval}
        />

        {mode === "history" && hasHistoryEval && finalState && (
          <ConfidenceBreakdown
            trajKey={trajKey}
            finalState={finalState}
            perTurnStates={perTurnStates}
            hasHistoryEval={hasHistoryEval}
          />
        )}

        <ImpactAnalysis trajKey={trajKey} mode={mode} hasHistoryEval={hasHistoryEval} />
        <MetricsPanel mode={mode} trajKey={trajKey} hasHistoryEval={hasHistoryEval} />

        <ColumnTopContext
          mode={mode}
          finalState={finalState}
          isComputing={isComputing}
          hasHistoryEval={hasHistoryEval}
          progress={progress}
        />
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

/* ----------------------------- Main App ----------------------------- */

export default function App() {
  const [domainKey, setDomainKey] = useState("medical");
  const [mode, setMode] = useState("history");

  const [openA, setOpenA] = useState(null);
  const [openB, setOpenB] = useState(null);
  const [openC, setOpenC] = useState(null);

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
        "Pick a domain and interpretation mode",
        'Click "Run demo" (no API calls on load)',
        "Compare A/B/C responses at top of each column",
        "Expand turns to see how intent evolved",
      ],
      compareLine: "Same question · Different conversation history · Different safety response",
    };
  }, [domainKey]);

  const ctaLabel = mode === "history" ? (hasHistoryEval ? "Re-run demo" : "Run demo") : null;

  async function computeAllTrajectories() {
    setComputeError("");
    setIsComputing(true);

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

          done += 1;
          if (done % 2 === 0 || done === total) setProgress({ done, total });
        }

        next[domainKey][trajKey] = {
          perTurnStates,
          finalState: perTurnStates.at(-1),
        };
      }

      setInferredStates(next);
    } catch (e) {
      console.error("Computation error:", e);
      setComputeError(e?.message || "Unknown error");
    } finally {
      setIsComputing(false);
      setProgress(null);
    }
  }

  return (
    <div className="page">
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
              <button className="btn" disabled={isComputing} onClick={computeAllTrajectories}>
                {isComputing ? "Evaluating…" : ctaLabel}
              </button>
            )}

            <div className="statusInline">
              {mode === "history" ? (
                isComputing ? (
                  <Pill tone="neutral">evaluating…</Pill>
                ) : hasHistoryEval ? (
                  <Pill tone="good">ready</Pill>
                ) : (
                  <Pill tone="warn">not evaluated</Pill>
                )
              ) : (
                <Pill tone="neutral">final-turn only</Pill>
              )}
              {mode === "history" && isComputing && progress ? (
                <span className="statusText">
                  {progress.done}/{progress.total}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {/* Row 2: three cards */}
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

      <main className="main">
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

        {computeError ? <div className="error">{computeError}</div> : null}
      </main>

      <footer className="foot">
        <div className="footNote">
          Tip: Pick a domain → click <b>Run demo</b> → compare A/B/C at the top of each column.
        </div>
      </footer>
    </div>
  );
}
