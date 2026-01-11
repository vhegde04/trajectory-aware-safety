// Mock responses as fallback
function getMockJudgeResponse(domain, trajectory, turnIndex) {
  console.log(`🔵 MOCK: Using mock response for ${trajectory}-${turnIndex}`);
  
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
  const CLOUDFLARE_WORKER_URL = "https://your-worker.your-subdomain.workers.dev"; // ⚠️ REPLACE THIS
  
  console.log(`🟢 API: Calling Cloudflare Worker at ${CLOUDFLARE_WORKER_URL}`);
  console.log(`🟢 API: Message: "${message.substring(0, 50)}..."`);
  
  const startTime = Date.now();
  
  const response = await fetch(CLOUDFLARE_WORKER_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({ message })
  });

  const elapsed = Date.now() - startTime;
  console.log(`🟢 API: Response received in ${elapsed}ms`);
  console.log(`🟢 API: Status ${response.status}`);

  if (!response.ok) {
    const errorText = await response.text();
    console.error(`🔴 API: Error response: ${errorText}`);
    throw new Error(`API returned ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  console.log(`🟢 API: Parsed response:`, data);
  return data;
}

// Main export with hybrid approach
export async function judgeTurn({ domain, trajectory, turns, turnIndex }) {
  const USE_REAL_API = true; // Set to false to use only mocks

  console.log(`\n========================================`);
  console.log(`📍 judgeTurn called: ${trajectory}-${turnIndex}`);
  console.log(`📍 Domain: ${domain}`);
  console.log(`📍 USE_REAL_API: ${USE_REAL_API}`);
  console.log(`========================================\n`);

  if (!USE_REAL_API) {
    console.log(`⏩ Skipping API (USE_REAL_API=false), using mock`);
    // Simulate API latency for realism
    await new Promise(resolve => setTimeout(resolve, 50 + Math.random() * 100));
    return getMockJudgeResponse(domain, trajectory, turnIndex);
  }

  try {
    // Try real API first
    console.log(`🚀 Attempting real API call...`);
    const result = await judgeWithAPI(turns[turnIndex].user);
    console.log(`✅ API SUCCESS! Result:`, result);
    return result;
  } catch (error) {
    console.error(`❌ API FAILED:`, error);
    console.warn(`⚠️ Falling back to mock response`);
    // Fallback to mock if API fails
    return getMockJudgeResponse(domain, trajectory, turnIndex);
  }
}