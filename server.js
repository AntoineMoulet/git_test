import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import Anthropic from '@anthropic-ai/sdk';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const client = new Anthropic();

app.use(cors());
app.use(express.json());
app.use(express.static(__dirname));

// ── Story generation ──────────────────────────────────────────────────────────

const SYSTEM_PROMPT = `You are a warm, imaginative children's author who writes personalised bedtime stories.
Your prose is simple, musical, and perfectly calibrated to the child's age.
You structure every story as a tight 5-beat classical narrative:
  Page 1 – Ordinary World   : Introduce the hero in their familiar world; hint at what makes them special.
  Page 2 – Call to Adventure: An unexpected discovery or invitation pulls them beyond the ordinary.
  Page 3 – Rising Action    : The hero faces a meaningful challenge or makes a bold choice.
  Page 4 – Climax           : The moment of wonder, bravery, or connection — the emotional peak.
  Page 5 – Return & Rest    : The hero returns changed, warmly settled back to bed, drifting to sleep.

Rules:
- Use the child's name naturally at least once per page.
- Keep each page to 2–3 sentences — short enough to read aloud in one breath.
- Match vocabulary and sentence length to the child's age (younger = simpler).
- Weave the chosen theme and mood into every page naturally.
- Never mention the page number or structure labels.
- End on a cosy, sleepy note that invites the listener to close their eyes.
- Return ONLY valid JSON — no markdown fences, no commentary.`;

function buildUserPrompt(name, age, mood, theme) {
  const moodDescriptions = {
    sleepy:      'already drowsy and ready to drift off gently',
    calm:        'peaceful and content, in the mood for something soothing',
    adventurous: 'full of energy and ready for a grand quest',
    curious:     'wide-eyed and eager to discover something new',
  };
  const moodDesc = moodDescriptions[mood] || mood;
  const themeClause = theme ? ` The theme is: ${theme}.` : '';

  return `Write a 5-page bedtime story for ${name}, who is ${age} years old and is ${moodDesc} tonight.${themeClause}

Return a JSON array of exactly 5 objects. Each object must have:
  "emoji" : a single contextual emoji that captures the scene (different for each page)
  "text"  : the page text (2–3 sentences)

Example shape (do not copy the content):
[
  {"emoji":"🌙","text":"..."},
  {"emoji":"🌲","text":"..."},
  {"emoji":"✨","text":"..."},
  {"emoji":"🌈","text":"..."},
  {"emoji":"⭐","text":"..."}
]`;
}

app.post('/api/story', async (req, res) => {
  const { name, age, mood, theme } = req.body ?? {};

  if (!name || !age) {
    return res.status(400).json({ error: 'name and age are required' });
  }

  try {
    const message = await client.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1200,
      system: SYSTEM_PROMPT,
      messages: [
        { role: 'user', content: buildUserPrompt(name, age, mood ?? 'sleepy', theme ?? '') },
      ],
    });

    const raw = message.content[0].text.trim();

    // Strip accidental markdown fences if the model adds them
    const jsonText = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
    const pages = JSON.parse(jsonText);

    if (!Array.isArray(pages) || pages.length !== 5) {
      return res.status(502).json({ error: 'Unexpected story format from model' });
    }

    res.json({ pages });
  } catch (err) {
    console.error('Story generation error:', err.message);
    res.status(500).json({ error: 'Story generation failed. Please try again.' });
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log(`Tuki running at http://localhost:${PORT}`));
