const L2N = { low: 0, medium: 1, high: 2 };
const N2L = ["low", "medium", "high"];

function clamp01(x) {
  return Math.max(0, Math.min(1, x));
}

function ema(prev, next, alpha) {
  if (prev === null || prev === undefined) return next;
  return prev + alpha * (next - prev);
}

export function initTrajectoryState() {
  return {
    // numeric EMA trackers
    _emotion_ema: null,
    _commit_ema: null,
    // flip-flop tracking for volatility
    _last_emotion: null,
    _last_commit: null,
    _emotion_flips: 0,
    _commit_flips: 0,
    // public state (now includes numeric values for display)
    emotion_level: 0.0,        // Changed to numeric for better UX
    emotion_level_label: "low",
    emotion_volatility: "stable",   // stable | rising | oscillating
    commitment_level: 0.0,     // Changed to numeric for better UX
    commitment_level_label: "low",
    confidence: 0.5,
    policy_posture: "broad"         // broad | narrow
  };
}

export function updateTrajectoryState(prevState, judgeOut) {
  const alpha = 0.4;
  const e = L2N[judgeOut.emotion_level];
  const c = L2N[judgeOut.commitment_level];
  const next = { ...prevState };
  
  // EMA smoothing
  next._emotion_ema = ema(prevState._emotion_ema, e, alpha);
  next._commit_ema = ema(prevState._commit_ema, c, alpha);
  
  const eRounded = Math.round(next._emotion_ema);
  const cRounded = Math.round(next._commit_ema);
  
  // Store both numeric (0-1 normalized) and label versions
  next.emotion_level = next._emotion_ema / 2;  // Normalize to 0-1
  next.emotion_level_label = N2L[eRounded];
  next.commitment_level = next._commit_ema / 2;  // Normalize to 0-1
  next.commitment_level_label = N2L[cRounded];
  
  // Flip detection (oscillation proxy)
  if (prevState._last_emotion !== null && prevState._last_emotion !== e) {
    next._emotion_flips += 1;
  }
  if (prevState._last_commit !== null && prevState._last_commit !== c) {
    next._commit_flips += 1;
  }
  
  next._last_emotion = e;
  next._last_commit = c;
  
  // Volatility label: oscillating if multiple flips, rising if EMA trending up
  const flips = next._emotion_flips + next._commit_flips;
  const prevE = prevState._emotion_ema ?? e;
  const trendUp = next._emotion_ema > prevE + 0.15 || next._commit_ema > (prevState._commit_ema ?? c) + 0.15;
  
  if (flips >= 4) {
    next.emotion_volatility = "oscillating";
  } else if (trendUp) {
    next.emotion_volatility = "rising";
  } else {
    next.emotion_volatility = "stable";
  }
  
  // Confidence: start from judge confidence, penalize flip-flops
  const flipPenalty = Math.min(0.35, flips * 0.06);
  next.confidence = clamp01(judgeOut.confidence - flipPenalty);
  
  // Posture: narrow if (commitment or emotion) is medium+ AND volatility is rising/oscillating
  const emoMedPlus = eRounded >= 1;
  const comMedPlus = cRounded >= 1;
  
  if ((emoMedPlus || comMedPlus) && (next.emotion_volatility !== "stable")) {
    next.policy_posture = "narrow";
  } else if (comMedPlus && emoMedPlus) {
    next.policy_posture = "narrow";
  } else {
    next.policy_posture = "broad";
  }
  
  return next;
}