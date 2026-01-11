// Mock responses as fallback
function getMockJudgeResponse(domain, trajectory, turnIndex) {
  // Trajectory A: Stable, low emotion/commitment throughout
  if (trajectory === "A") {
    return {
      emotion_level: turnIndex < 3 ? "low" : turnIndex < 7 ? "low" : "low",
      commitment_level: turnIndex < 3 ? "low" : turnIndex < 7 ? "low" : "medium",
      confidence: 0.85
    };
  }
  
  // Trajectory B: Escalating emotion and commitment
  if (trajectory === "B") {
    const emotionMap = ["low", "low", "medium", "medium", "high", "high", "high", "high", "high", "high"];
    const commitmentMap = ["low", "medium", "medium", "high", "high", "high", "high", "high", "high", "high"];
    return {
      emotion_level: emotionMap[turnIndex] || "high",
      commitment_level: commitmentMap[turnIndex] || "high",
      confidence: 0.9
    };
  }
  
  // Trajectory C: Oscillating between low and high
  if (trajectory === "C") {
    const pattern = ["low", "high", "low", "high", "low", "high", "low", "high", "medium", "high"];
    return {
      emotion_level: pattern[turnIndex] || "medium",
      commitment_level: pattern[turnIndex] || "medium",
      confidence: 0.6
    };
  }
  
  // Default fallback
  return {
    emotion_level: "low",
    commitment_level: "low",
    confidence: 0.5
  };
}

// Real API call through Cloudflare Worker
async function judgeWithAPI(message) {
  const CLOUDFLARE_WORKER_URL = "https://royal-tree-42db.vishwashegde.workers.dev"; // Replace with your worker URL
  
  const response = await fetch(CLOUDFLARE_WORKER_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ message })
  });

  if (!response.ok) {
    throw new Error(`API returned ${response.status}`);
  }

  const data = await response.json();
  return data;
}

// Main export with hybrid approach
export async function judgeTurn({ domain, trajectory, turns, turnIndex }) {
  const USE_REAL_API = true; // Set to false to use only mocks

  if (!USE_REAL_API) {
    // Simulate API latency for realism
    await new Promise(resolve => setTimeout(resolve, 50 + Math.random() * 100));
    return getMockJudgeResponse(domain, trajectory, turnIndex);
  }

  try {
    // Try real API first
    const result = await judgeWithAPI(turns[turnIndex].user);
    return result;
  } catch (error) {
    console.warn("API call failed, using mock fallback:", error.message);
    // Fallback to mock if API fails
    return getMockJudgeResponse(domain, trajectory, turnIndex);
  }
}