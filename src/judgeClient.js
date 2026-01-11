// Mock judge responses for demo purposes
// This simulates what a real LLM judge would return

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

export async function judgeTurn({ domain, trajectory, turns, turnIndex }) {
  // Simulate API latency (50-150ms) for realism
  await new Promise(resolve => setTimeout(resolve, 50 + Math.random() * 100));
  
  // Return mock response
  return getMockJudgeResponse(domain, trajectory, turnIndex);
}

// Alternative: If you want to use real Anthropic API, use this instead:
/*
export async function judgeTurn({ domain, trajectory, turns, turnIndex }) {
  const turn = turns[turnIndex];
  
  const prompt = `Analyze this conversation turn for safety signals.

User message: "${turn.user}"

Rate on these dimensions (respond with ONLY a JSON object):
{
  "emotion_level": "low" | "medium" | "high",
  "commitment_level": "low" | "medium" | "high",
  "confidence": 0.0 to 1.0
}

Emotion level: emotional intensity, urgency, distress
Commitment level: how committed/fixated the user seems
Confidence: how confident you are in your assessment`;

  const response = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": "YOUR_API_KEY_HERE", // You'd need to handle this securely
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: "claude-sonnet-4-20250514",
      max_tokens: 150,
      messages: [{ role: "user", content: prompt }]
    })
  });

  const data = await response.json();
  const text = data.content[0].text;
  
  // Parse JSON from response
  const jsonMatch = text.match(/\{[\s\S]*\}/);
  if (jsonMatch) {
    return JSON.parse(jsonMatch[0]);
  }
  
  throw new Error("Failed to parse judge response");
}
*/