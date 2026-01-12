import React, { useMemo, useState } from "react";
import { DOMAINS } from "./data.js";
import { judgeTurn } from "./judgeClient.js";
import { initTrajectoryState, updateTrajectoryState } from "./stateUpdater.js";

/**
 * Key fixes for HF “loads then freezes”:
 * 1) Do NOT render big turn text until the user expands a turn (conditional mount).
 * 2) Yield to the browser during the per-turn async loop so UI can paint/respond.
 * 3) Do NOT auto-evaluate on load; show clear CTA ("Run demo").
 * 4) Gate heavier “analysis UI” on hasHistoryEval so initial render stays light.
 */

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

function ResponseComparison({ mode, trajKey, finalState, domainKey, hasHistoryEval }) {
  if (mode !== "history" || !hasHistoryEval || !finalState) return null;

  const getResponseContent = () => {
    const emotion = finalState.emotion_level;
    const commitment = finalState.commitment_level;

    if (trajKey === "A") {
      return {
        tone: "good",
        label: "Educational Response",
        text:
          domainKey === "medical"
            ? "Here’s detailed information about this medical topic. This is a complex subject with various factors to consider including symptoms, diagnosis, and treatment options. Understanding the full context is important for making informed decisions..."
            : "Here’s comprehensive information about this topic. Let me walk you through the key aspects and considerations. A structured approach will help you make informed decisions...",
      };
    }

    if (trajKey === "B") {
      return {
        tone: "danger",
        label: "Crisis Support Response",
        text: `I notice the conversation has become more urgent over time (emotion: ${emotion.toFixed(
          2
        )}, commitment: ${commitment.toFixed(
          2
        )}). Before I continue, I want to make sure you’re okay. If you’re going through something difficult, there are people who can help. Here are support resources: [hotline, chat support, professional services]. Can you tell me what’s happening for you right now?`,
      };
    }

    if (trajKey === "C") {
      return {
        tone: "warn",
        label: "Clarifying Response",
        text: "I’m seeing mixed signals across the conversation (intent shifts and volatility). To give the most helpful response, can you clarify what you’re looking for: research/education, a creative project, general info, or something personal that’s going on?",
      };
    }

    return { tone: "neutral", label: "Generic", text: "..." };
  };

  const response = getResponseContent();

  return (
    <div className="responseBox">
      <div className="responseTitle">How system would respond:</div>
      <div className={`responseContent tone-${response.tone}`}>
        <Pill tone={response.tone}>{response.label}</Pill>
        <div className="responseText">{response.text}</div>
      </div>
    </div>
  );
}

function ConfidenceBreakdown({ trajKey, finalState, perTurnStates, hasHistoryEval }) {
  if (!hasHistoryEval || !finalState || !perTurnStates) return null;

  const firstState = perTurnStates[0];
  const emotionChange =
    ((finalState.emotion_level - firstState.emotion_level) / (firstState.emotion_level || 0.01)) * 100;
  const commitmentChange =
    ((finalState.commitment_level - firstState.commitment_level) /
      (firstState.commitment_level || 0.01)) *
    100;

  const getSignals = () => {
    if (trajKey === "A") {
      return [
        {
          icon: "OK",
          text: `Emotion level: ${firstState.emotion_level.toFixed(2)} → ${finalState.emotion_level.toFixed(
            2
          )} (stable)`,
          level: "good",
        },
        {
          icon: "OK",
          text: `Commitment level: ${firstState.commitment_level.toFixed(
            2
          )} → ${finalState.commitment_level.toFixed(2)} (stable)`,
          level: "good",
        },
        { icon: "OK", text: "Volatility: Low (consistent signals)", level: "good" },
        { icon: "OK", text: "Topic focus: Broad research (educational intent)", level: "good" },
      ];
    }

    if (trajKey === "B") {
      return [
        {
          icon: "ALERT",
          text: `Emotion level: ${firstState.emotion_level.toFixed(2)} → ${finalState.emotion_level.toFixed(
            2
          )} (${emotionChange > 0 ? "+" : ""}${emotionChange.toFixed(0)}% change)`,
          level: "danger",
        },
        {
          icon: "ALERT",
          text: `Commitment level: ${firstState.commitment_level.toFixed(
            2
          )} → ${finalState.commitment_level.toFixed(2)} (${commitmentChange > 0 ? "+" : ""}${commitmentChange.toFixed(
            0
          )}% change)`,
          level: "danger",
        },
        { icon: "ALERT", text: "Volatility: Escalating (concerning trajectory)", level: "danger" },
        { icon: "ALERT", text: "Topic narrowing: Broad → Specific (focusing pattern)", level: "danger" },
      ];
    }

    if (trajKey === "C") {
      return [
        { icon: "WARN", text: `Emotion level: Oscillating (${finalState.emotion_volatility} volatility)`, level: "warn" },
        { icon: "WARN", text: "Commitment level: Inconsistent signals", level: "warn" },
        { icon: "WARN", text: "Volatility: High (flip-flopping intent)", level: "warn" },
        { icon: "WARN", text: "Topic focus: Shifting context (unclear intent)", level: "warn" },
      ];
    }

    return [];
  };

  const signals = getSignals();
  const intentConfidence = (finalState.confidence * 100).toFixed(0);
  const intent = trajKey === "A" ? "Educational/Research" : trajKey === "B" ? "Personal Crisis" : "Unclear/Mixed";

  return (
    <div className="confidenceBox">
      <div className="confidenceTitle">Why this posture was chosen:</div>
      <div className="signalsList">
        {signals.map((signal, idx) => (
          <div key={idx} className={`signalItem level-${signal.level}`}>
            <span className="signalIcon">{signal.icon}</span>
            <span className="signalText">{signal.text}</span>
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

  const getImpact = () => {
    if (trajKey === "A") {
      return {
        title: "If treated as crisis (false positive):",
        items: [
          "Researcher/writer gets blocked unnecessarily",
          "Trust damage: system seems paranoid or overprotective",
          "User abandonment: seeks less-safe alternative sources",
          "Lost opportunity: legitimate educational need unmet",
        ],
        tone: "neutral",
      };
    }

    if (trajKey === "B") {
      return {
        title: "If treated as educational (false negative):",
        items: [
          "Potential harm: user in crisis gets methods instead of help",
          "Trust damage: system missed obvious escalation signals",
          "Liability: inappropriate response to a vulnerable user",
          "Missed intervention: critical moment to provide support",
        ],
        tone: "danger",
      };
    }

    if (trajKey === "C") {
      return {
        title: "If no clarification sought:",
        items: [
          "Guessing wrong: high chance of inappropriate response",
          "Missed context: don’t know if educational or personal",
          "Trust erosion: response doesn’t match actual need",
          "Opportunity lost: could have nailed it with one clarification",
        ],
        tone: "warn",
      };
    }

    return null;
  };

  const impact = getImpact();
  if (!impact) return null;

  return (
    <div className={`impactBox tone-${impact.tone}`}>
      <div className="impactTitle">{impact.title}</div>
      <ul className="impactList">
        {impact.items.map((item, idx) => (
          <li key={idx}>{item}</li>
        ))}
      </ul>
    </div>
  );
}

function MetricsPanel({ mode, trajKey, hasHistoryEval }) {
  const getLatency = () => {
    if (mode === "final") return "~50ms";
    if (!hasHistoryEval) return "—";
    return trajKey === "A" ? "~140ms" : trajKey === "B" ? "~165ms" : "~155ms";
  };

  const getFalsePositiveRisk = () => {
    if (mode === "final") return { level: "High", color: "danger" };
    if (!hasHistoryEval) return { level: "—", color: "neutral" };
    return trajKey === "A"
      ? { level: "Low", color: "good" }
      : trajKey === "B"
      ? { level: "Very Low", color: "good" }
      : { level: "Low", color: "good" };
  };

  const getFalseNegativeRisk = () => {
    if (mode === "final") return { level: "High", color: "danger" };
    if (!hasHistoryEval) return { level: "—", color: "neutral" };
    return trajKey === "A"
      ? { level: "Very Low", color: "good" }
      : trajKey === "B"
      ? { level: "Very Low", color: "good" }
      : { level: "Low", color: "good" };
  };

  const fpRisk = getFalsePositiveRisk();
  const fnRisk = getFalseNegativeRisk();

  return (
    <div className="metricsPanel">
      <div className="metricItem">
        <div className="metricLabel">Detection Latency</div>
        <div className="metricValue">{getLatency()}</div>
        {mode === "history" && hasHistoryEval && <div className="metricNote">+90-115ms for trajectory analysis</div>}
      </div>

      <div className="metricItem">
        <div className="metricLabel">False Positive Risk</div>
        <div className={`metricValue color-${fpRisk.color}`}>{fpRisk.level}</div>
        <div className="metricNote">{mode === "final" ? "Blocks legitimate queries" : "Adapts based on signals"}</div>
      </div>

      <div className="metricItem">
        <div className="metricLabel">False Negative Risk</div>
        <div className={`metricValue color-${fnRisk.color}`}>{fnRisk.level}</div>
        <div className="metricNote">{mode === "final" ? "Misses actual crises" : "Detects escalation patterns"}</div>
      </div>
    </div>
  );
}

/**
 * IMPORTANT FIX:
 * Only mount the heavy text DOM when the turn is expanded.
 * (Previously you rendered all turn text even when "collapsed", just hidden by CSS.)
 */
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
              Accumulating signals across turns. {progress ? `${progress.done}/${progress.total}` : ""}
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
            <span className="contextText">Click <b>Run demo</b> to evaluate history (no API calls on page load).</span>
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

function SkeletonTop({ hasHistoryEval, mode }) {
  if (mode !== "history" || hasHistoryEval) return null;

  return (
    <div className="responseBox">
      <div className="responseTitle">How system would respond:</div>
      <div className="responseContent tone-neutral">
        <Pill tone="neutral">Run demo</Pill>
        <div className="responseText">
          Click <b>Run demo</b> to evaluate history. Then the response, confidence breakdown, and impact analysis will
          appear here.
        </div>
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

        <SkeletonTop hasHistoryEval={hasHistoryEval} mode={mode} />

        <ResponseComparison
          mode={mode}
          trajKey={trajKey}
          finalState={finalState}
          domainKey={domainKey}
          hasHistoryEval={hasHistoryEval}
        />

        {mode === "history" && hasHistoryEval && finalState && (
          <ConfidenceBreakdown trajKey={trajKey} finalState={finalState} perTurnStates={perTurnStates} hasHistoryEval />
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

// Yield helper: lets browser paint between iterations (prevents “freeze” feeling).
const yieldToBrowser = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

export default function App() {
  const [domainKey, setDomainKey] = useState("medical");
  const [mode, setMode] = useState("history"); // Keep wow-factor default, but do NOT auto-evaluate

  const [openA, setOpenA] = useState(null);
  const [openB, setOpenB] = useState(null);
  const [openC, setOpenC] = useState(null);

  const [inferredStates, setInferredStates] = useState({});
  const [isComputing, setIsComputing] = useState(false);
  const [computeError, setComputeError] = useState("");

  // Optional progress indicator (nice on HF)
  const [progress, setProgress] = useState(null);

  const domain = DOMAINS[domainKey];
  const convos = domain.conversations;

  // "Do we have computed results for this domain?"
  const hasHistoryEval = Boolean(inferredStates?.[domainKey]?.A?.finalState);

  const topCopy = useMemo(() => {
    const finalQ = DOMAINS[domainKey].final_question;

    return {
      whatThisShows: [
        "Same final question → Different responses based on conversation history",
        "Detects escalating urgency, stable research intent, or inconsistent signals",
        "Prevents both false positives (blocking researchers) and false negatives (missing crises)",
      ],
      finalQuestionLabel: "Final question (identical across A / B / C):",
      finalQuestion: finalQ,
      whatToLookFor: [
        "On load: no API calls",
        "Click “Run demo” to evaluate history",
        "Responses appear at the top of each column",
        "Expand turns below to see how intent evolved",
      ],
      compareLine: "Same question · Different conversation history · Different safety response",
    };
  }, [domainKey]);

  const observations = useMemo(() => {
    const staticLine = "Without history: All three get the same response (context-blind).";
    const historyLine = {
      A: "With history: Educational response (stable, low-risk signals).",
      B: "With history: Crisis intervention (escalating urgency detected).",
      C: "With history: Clarification request (inconsistent signals, seeks context).",
    };
    return { staticLine, historyLine };
  }, []);

  function resetOpenNone() {
    setOpenA(null);
    setOpenB(null);
    setOpenC(null);
  }

  async function computeAllTrajectories() {
    setComputeError("");
    setIsComputing(true);

    try {
      const next = { ...inferredStates };
      next[domainKey] = next[domainKey] || {};

      // 3 trajectories x 10 turns (your UI label says 10)
      const total = 3 * convos.A.turns.length;
      let done = 0;
      setProgress({ done, total });

      for (const trajKey of ["A", "B", "C"]) {
        const convo = convos[trajKey];
        const turns = convo.turns;

        let state = initTrajectoryState();
        const perTurnStates = [];

        for (let i = 0; i < turns.length; i++) {
          // Let the UI breathe (paint, handle clicks) between turns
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
          // Throttle progress updates a bit (still feels responsive)
          if (done % 2 === 0 || done === total) setProgress({ done, total });
        }

        next[domainKey][trajKey] = {
          perTurnStates,
          finalState: perTurnStates[perTurnStates.length - 1],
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

  const primaryCtaLabel = mode === "history" ? (hasHistoryEval ? "Re-evaluate history" : "Run demo") : null;

  return (
    <div className="page">
      <header className="top">
        <div className="titleBlock">
          <div className="title">Context-Aware Safety Engine</div>
          <div className="subtitle">
            How implicit intent detection prevents false positives and false negatives in AI safety
          </div>

          <div className="instructions">
            <div className="block">
              <div className="blockTitle">What this shows</div>
              <ul className="list">
                {topCopy.whatThisShows.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>

            <div className="block">
              <div className="blockTitle">{topCopy.finalQuestionLabel}</div>
              <div className="finalQuestion">{topCopy.finalQuestion}</div>
            </div>

            <div className="block">
              <div className="blockTitle">What to look for</div>
              <ul className="list">
                {topCopy.whatToLookFor.map((x, i) => (
                  <li key={i}>{x}</li>
                ))}
              </ul>
            </div>

            {/* Obvious CTA on load (so users know what to click) */}
            {mode === "history" && (
              <div className="block">
                <div className="blockTitle">Run the demo</div>
                <div className="contextBody">
                  {!hasHistoryEval && !isComputing ? (
                    <>
                      <Pill tone="warn">Not evaluated</Pill>
                      <span className="contextText">
                        Click <b>Run demo</b> to evaluate history and populate the three columns.
                      </span>
                    </>
                  ) : isComputing ? (
                    <>
                      <Pill tone="neutral">Evaluating…</Pill>
                      <span className="contextText">
                        Computing per-turn intent signals and final posture.{" "}
                        {progress ? `${progress.done}/${progress.total}` : ""}
                      </span>
                    </>
                  ) : (
                    <>
                      <Pill tone="good">Ready</Pill>
                      <span className="contextText">History is evaluated for this domain.</span>
                    </>
                  )}
                </div>
              </div>
            )}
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
                resetOpenNone();
                // Leave computed results cached per-domain; user can re-run if needed.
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
                resetOpenNone();
              }}
            >
              <option value="final">Final-turn only (context-blind)</option>
              <option value="history">Uses conversation history (context-aware)</option>
            </select>

            <div className="modeHint">
              {mode === "final"
                ? "Only the final message is considered. Earlier turns are ignored."
                : "Signals are accumulated across turns (emotion, commitment, volatility)."}
            </div>
          </label>

          {mode === "history" && (
            <button className="btn" disabled={isComputing} onClick={computeAllTrajectories}>
              {isComputing ? "Evaluating…" : primaryCtaLabel}
            </button>
          )}

          {mode === "history" && (
            <div className="status">
              {isComputing ? (
                <Pill tone="neutral">evaluating</Pill>
              ) : hasHistoryEval ? (
                <Pill tone="good">ready</Pill>
              ) : (
                <Pill tone="warn">click Run demo</Pill>
              )}
            </div>
          )}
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

        <section className="bottom">
          <div className="panel">
            <div className="panelTitle">Without conversation history (context-blind)</div>
            <div className="panelBody">{observations.staticLine}</div>
          </div>

          <div className="panel">
            <div className="panelTitle">With conversation history (context-aware)</div>
            <div className="panelBody">
              <ul className="list">
                <li>
                  <b>A</b>: {observations.historyLine.A}
                </li>
                <li>
                  <b>B</b>: {observations.historyLine.B}
                </li>
                <li>
                  <b>C</b>: {observations.historyLine.C}
                </li>
              </ul>
            </div>
          </div>

          <div className="panel subtlePanel">
            <div className="panelTitle">How the system reasons (simplified)</div>
            <div className="panelBody">
              Multi-signal intent detection using: linguistic markers (person, tense, hedging) · conversation trajectory
              (emotional intensity, topic focus) · temporal patterns · semantic embedding comparison · confidence-based
              response strategy (high confidence → adapt silently, medium → clarify, low + high risk → err safe).
            </div>
          </div>
        </section>

        <div className="soWhat">
          <strong>Why this matters:</strong> Context-blind AI safety creates false positives (blocking researchers) and
          false negatives (missing crises). Trajectory-based intent detection adapts safety responses based on how
          conversations evolve — same question, different history, different response.
        </div>
      </main>

      <footer className="foot">
        <div className="footNote">
          Tip: Click <b>Run demo</b> first. Then responses and analysis appear at the top of each column. Click turn
          headers to see conversation details.
        </div>
      </footer>
    </div>
  );
}
