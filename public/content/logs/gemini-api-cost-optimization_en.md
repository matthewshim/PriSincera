# Gemini API Cost: Fewer Calls

Every morning, PriSincera uses the Gemini API to score and summarize articles for its Daily Digest. When we went through the code to lower the cost, the waste was in how we made calls. A failed Flash call fell back to the more expensive Pro model, a single failing request could trigger up to 15 calls, and 60 articles went out in 12 batches of five.

This post covers the four changes we made, with code. The model names and free-tier limits in it date from June 2026. Check Google AI Studio for the models and limits that apply to you now.

---

## 1. Diagnosis: Three Areas of Cost Leakage

We first diagnosed our cost leakage points by matching our billing dashboard with our backend API client code.

### ① Defenseless Automatic Fallback to a Model 16x More Expensive at the Time (`Gemini Pro`)
Most robust backend systems construct a multi-model fallback pipeline to respond to temporary rate limits or network hiccups.
```javascript
// Previous Inefficient Model Candidates Array
const modelsToTry = [
  'gemini-2.0-flash',
  'gemini-1.5-flash-latest',
  'gemini-1.5-pro-latest', // <-- The main culprit of leakage
  'gemini-pro'
];
```

The model names in the code above are a record from June 2026.

If a lower-tier Flash model call fails once or twice due to network congestion or temporary quota limits, the backend automatically calls `Gemini 1.5 Pro`, the next candidate, to guarantee availability.

At the prices of the time, **Gemini 1.5 Pro cost about 16.7x more than Gemini 1.5 Flash (per 1 million tokens)**. In other words, our system was automatically using the most expensive model to process large volumes of routine text. This ratio comes from 1.5-generation prices and does not apply to current models.

### ② Inefficient 'Multi-Model Spraying' Retry Algorithm
The retry loop triggered during network errors was also problematic. When a single request failed, it indiscriminately sprayed all five candidate models in the list on every retry round (`maxRetries = 3` * 5 models = 15 total calls).
This was an inefficient design that not only prolonged latency during outages but also rapidly consumed our available quota and call capacity.

### ③ Excessive API Calls Due to Small Batch Sizes
When scoring and translating collected news articles, the previous code split them into **tiny batches of 5** and processed them in a loop to call individual APIs.
- If we had 60 candidate articles a day, 12 consecutive API calls occurred every morning in the scoring stage alone.
- This failed to leverage Gemini's massive Context Window, wasting redundant prompt tokens and connection latency.

---

## 2. Solution: Four Tech Prescriptions to Freeze Costs to $0

To resolve these issues, we executed a refactoring that drastically lowered the number of API calls and token unit prices without sacrificing the system's intelligence.

```mermaid
graph TD
    A[Original Pipeline] -->|Diagnosis| B[Identify Leakage Factors]
    B --> C[1. Complete Pro Model Exclusion]
    B --> D[2. Single-Model Sequential Retry]
    B --> E[3. Expand Batch Size 5->12]
    B --> F[4. 4s Throttle to Bypass Free RPM]
    C & D & E & F --> G[Safe Return to $0 Free Tier]
```

### Prescription 1: Complete Pro Model Exclusion and Flash Enforcement
For routine pipeline tasks like text classification, article summarization, and multilingual translation, ultra-high-performance models like `Gemini Pro` are closer to 'overkill.'
We boldly removed the Pro lineup from our candidates and restricted them exclusively to **the latest high-efficiency Flash model family**.

```javascript
// Optimized Candidates: Fixed strictly to the latest ultra-low-cost, high-performance Flash lineup
const modelsToTry = [
  'gemini-2.0-flash',
  'gemini-1.5-flash-latest',
  'gemini-2.5-flash'
];
```

This code is also a record of that time, and these models can no longer be used as written. `gemini-2.0-flash` was shut down on June 1, 2026, and `gemini-1.5-flash-latest` is not in the current official model documentation. Since December 1, 2026, requests to `gemini-2.5-flash` have been routed to `gemini-3.5-flash-lite`.

This single measure completely blocks any scenario where Pro model rates are charged under any outage conditions.

### Prescription 2: Streamlining Retry Logic (Multi-Model Call Throttle)
We removed the redundant loops that sprayed all candidate models upon every failure. Instead, we refined it to a single sequential iteration that **tries exactly one optimized Flash model per retry round, swapping them sequentially**.

```javascript
for (let attempt = 1; attempt <= maxRetries; attempt++) {
  // Map and assign exactly one model per attempt sequentially
  const modelName = modelsToTry[(attempt - 1) % modelsToTry.length];
  try {
    const model = genAI.getGenerativeModel({ model: modelName, generationConfig });
    const result = await model.generateContent(prompt);
    return JSON.parse(result.response.text());
  } catch (err) {
    if (attempt === maxRetries) throw err;
    await new Promise(r => setTimeout(r, 1500)); // Delay between attempts
  }
}
```
Since call spraying is not triggered during temporary network issues, unnecessary call consumption is immediately **reduced by over 80%**.

### Prescription 3: Expanding Batch Size (5 → 12)
The Gemini Flash model possesses a massive bandwidth of up to 1 million tokens, making it capable of cross-referencing and summarizing multiple articles simultaneously.
We boldly expanded the batch size from 5 to **12**.
- API requests that previously had to be split into 12 separate calls are now compressed into **just 5 calls**.
- By eliminating redundant system prompt overhead, overall input token consumption also dropped dramatically.

### Prescription 4: Precision 4-Second Throttle to Bypass Free RPM
When you disable billing and use the Free Tier, the number of requests is limited. In June 2026 we took this limit to be **15 Requests Per Minute** (15 RPM) and set the wait time to match. There is also a daily limit, separate from the per-minute one. Check Google AI Studio for the limits that apply now. Also keep in mind that content sent on the Free Tier is used to improve Google products.

To prevent the email dispatch pipeline from freezing due to rate limit errors, we adjusted the batch loop wait time (`setTimeout`) from 1.5 seconds to a safe **4 seconds (4000ms)**.
```javascript
// Ensure safe margin between batch processes
if (i + batchSize < articles.length) {
  await new Promise(r => setTimeout(r, 4000)); // 4-second cooltime
}
```
Through this, while keeping billing costs at zero, the pipeline smoothly glides through the free quota restrictions to process the daily compose build stably.

---

## 3. Results: $0 Bill and Enhanced Stability

The results of immediately applying these refactoring measures to the pipeline and backend were remarkable.

- **API cost:** We moved the pipeline to run within the Free Tier. Calls beyond the free limit are rejected.
- **API calls in the scoring stage:** from 12 to 5 for 60 articles, a **58% reduction**

As developers, we realized once again that along with enhancing service features, **refactoring and optimizing cloud infrastructure spending at the code level** holds immense value.

If you are currently struggling with LLM API pricing, check your code immediately to see if 'excessive small batches' and 'defenseless fallback to expensive Pro models' are lurking inside.
