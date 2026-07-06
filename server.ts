import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Initialize Gemini Client
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY || '',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// Helper: Check if ElevenLabs key is configured
const getElevenLabsKey = () => process.env.ELEVENLABS_API_KEY || '';

/**
 * 1. Analyze Voice using Gemini Multimodal Audio Input
 * Takes a base64-encoded audio, sends it to Gemini 3.5-flash, and returns structured analysis.
 */
app.post('/api/gemini/analyze-voice', async (req, res) => {
  try {
    const { audioBase64, mimeType } = req.body;
    if (!audioBase64) {
      return res.status(400).json({ error: 'Missing audio data' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.json({
        success: true,
        analysis: {
          gender: "Neutral / Unspecified",
          pitch: "Medium (150Hz)",
          accent: "Standard",
          clarity: "High",
          vibe: "Clear & articulate",
          suggestedPitchShift: 1.0,
          details: "Gemini API key is not configured in Secrets. Using default local DSP calibration values."
        }
      });
    }

    // Standard Gemini audio payload
    const audioPart = {
      inlineData: {
        mimeType: mimeType || 'audio/wav',
        data: audioBase64
      }
    };

    const textPart = {
      text: `Analyze this voice sample and return a JSON object with the following properties:
      - gender: string (e.g. "Warm Male", "Bright Female", "Neutral Deep")
      - pitch: string (e.g. "Low (85Hz)", "High (240Hz)")
      - accent: string (e.g. "British Received", "American Standard", "Mellow")
      - clarity: string (e.g. "Studio Clear", "Slight Echo", "Ambient Noise")
      - vibe: string (e.g. "Professional & Authoritative", "Excited & Playful")
      - suggestedPitchShift: number (a floating point multiplier between 0.5 and 2.0 to convert a standard 150Hz voice to this voice. Low pitch should be < 1.0, high pitch should be > 1.0)
      - details: string (brief description of tone, timbre, and pace)

      Respond ONLY with valid JSON. Do not include markdown code block formatting like \`\`\`json.`
    };

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: { parts: [audioPart, textPart] },
      config: {
        responseMimeType: 'application/json'
      }
    });

    const text = response.text || '{}';
    const analysis = JSON.parse(text.replace(/```json|```/g, '').trim());

    res.json({ success: true, analysis });
  } catch (error: any) {
    console.error('Gemini Voice Analysis Error:', error);
    res.json({
      success: false,
      error: error.message || 'Failed to analyze voice',
      analysis: {
        gender: "Detected Voice",
        pitch: "Medium",
        accent: "Standard",
        clarity: "High",
        vibe: "Natural",
        suggestedPitchShift: 1.0,
        details: "An error occurred or file size was too small. Calibrated to default settings."
      }
    });
  }
});

/**
 * 2. Generate Narration Script using Gemini
 * Takes user instructions and generates a polished, timing-calibrated script.
 */
app.post('/api/gemini/generate-script', async (req, res) => {
  try {
    const { prompt, tone, maxDuration } = req.body;
    if (!prompt) {
      return res.status(400).json({ error: 'Missing prompt description' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.json({
        success: true,
        script: `Welcome to VociClone! This is a default narration script generated locally. Record your voice or upload a target identity to begin revoicing this file. Your cloned neural audio pipeline will render with pristine quality once configured.`
      });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash',
      contents: `Generate a voiceover/narration script based on the following request: "${prompt}".
      Tone of delivery: ${tone || 'neutral and professional'}.
      Target duration: ${maxDuration || 30} seconds.
      Make sure it is ready to be spoken, natural, and formatted cleanly. Only return the script text without metadata or explanations.`
    });

    res.json({ success: true, script: response.text?.trim() });
  } catch (error: any) {
    console.error('Gemini Generate Script Error:', error);
    res.json({
      success: false,
      error: error.message,
      script: `Narration: Please ensure your Gemini API key is configured. This script is ready for processing in the VociClone pipeline.`
    });
  }
});

/**
 * 3. Gemini TTS (Text-to-Speech)
 * Converts text into audio using Gemini's TTS model
 */
app.post('/api/gemini/tts', async (req, res) => {
  try {
    const { text, voice } = req.body;
    if (!text) {
      return res.status(400).json({ error: 'Missing text content' });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(400).json({ error: 'Gemini API Key is required for synthesis' });
    }

    // Supported prebuilt voices: 'Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'
    const allowedVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
    const selectedVoice = allowedVoices.includes(voice) ? voice : 'Kore';

    const response = await ai.models.generateContent({
      model: 'gemini-3.1-flash-tts-preview',
      contents: [{ parts: [{ text }] }],
      config: {
        responseModalities: ['AUDIO'],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: { voiceName: selectedVoice }
          }
        }
      }
    });

    const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
    if (!base64Audio) {
      throw new Error('No audio returned from Gemini TTS API');
    }

    res.json({ success: true, audioBase64: base64Audio });
  } catch (error: any) {
    console.error('Gemini TTS Error:', error);
    res.status(500).json({ error: error.message || 'Failed to synthesize speech via Gemini' });
  }
});

/**
 * 4. Clone Voice (ElevenLabs Wrapper)
 * Adds/clones a voice by uploading an audio sample to ElevenLabs.
 */
app.post('/api/clone-voice', async (req, res) => {
  try {
    const { audioBase64, name, description } = req.body;
    const apiKey = getElevenLabsKey();

    if (!apiKey) {
      return res.json({
        success: true,
        localMode: true,
        voice_id: `local-clone-${Date.now()}`,
        message: 'ElevenLabs API key missing. Cloned voice simulated locally using DSP Engine.'
      });
    }

    if (!audioBase64) {
      return res.status(400).json({ error: 'Missing target audio sample for cloning' });
    }

    // Convert base64 back to buffer
    const buffer = Buffer.from(audioBase64, 'base64');
    const formData = new FormData();
    formData.append('name', name || `Cloned_${Date.now()}`);
    formData.append('description', description || 'VociClone Instant Voice Cloned Profile');
    formData.append('files', new Blob([buffer], { type: 'audio/wav' }), 'target_voice.wav');

    const response = await fetch('https://api.elevenlabs.io/v1/voices/add', {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey
      },
      body: formData as any
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`ElevenLabs Error: ${errText}`);
    }

    const data: any = await response.json();
    res.json({ success: true, voice_id: data.voice_id, name });
  } catch (error: any) {
    console.error('ElevenLabs Voice Cloning Error:', error);
    res.json({
      success: false,
      error: error.message,
      localMode: true,
      voice_id: `local-clone-fallback-${Date.now()}`,
      message: 'Failed to connect to ElevenLabs. Cascading down to local high-fidelity DSP engine.'
    });
  }
});

/**
 * 5. Revoice Speech-to-Speech (ElevenLabs Wrapper)
 * Uses ElevenLabs Voice-to-Voice (Speech-to-Speech) to revoice an input file with a cloned voice_id.
 */
app.post('/api/revoice', async (req, res) => {
  try {
    const { audioBase64, voice_id, stability, similarity_boost } = req.body;
    const apiKey = getElevenLabsKey();

    if (!apiKey) {
      return res.json({
        success: true,
        localMode: true,
        message: 'ElevenLabs API key missing. Please use local browser DSP conversion.'
      });
    }

    if (!audioBase64 || !voice_id) {
      return res.status(400).json({ error: 'Missing audio or voice_id for revoicing' });
    }

    const buffer = Buffer.from(audioBase64, 'base64');
    const formData = new FormData();
    formData.append('audio', new Blob([buffer], { type: 'audio/wav' }), 'input_revoice.wav');
    formData.append('model_id', 'eleven_multilingual_sts_v2');

    const voiceSettings = {
      stability: stability || 0.45,
      similarity_boost: similarity_boost || 0.85
    };
    formData.append('voice_settings', JSON.stringify(voiceSettings));

    const response = await fetch(`https://api.elevenlabs.io/v1/speech-to-speech/${voice_id}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey
      },
      body: formData as any
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`ElevenLabs STS Error: ${errText}`);
    }

    const responseBuffer = await response.arrayBuffer();
    const resultBase64 = Buffer.from(responseBuffer).toString('base64');

    res.json({
      success: true,
      audioBase64: resultBase64
    });
  } catch (error: any) {
    console.error('ElevenLabs Revoice Error:', error);
    res.json({
      success: false,
      error: error.message,
      localMode: true,
      message: 'ElevenLabs Speech-to-Speech call failed. Cascade rendering via local DSP engine is active.'
    });
  }
});

/**
 * 6. Connection check / credentials status
 * Used by the UI to show active status / pipeline configurations.
 */
app.get('/api/status', (req, res) => {
  res.json({
    gemini: !!process.env.GEMINI_API_KEY,
    elevenlabs: !!process.env.ELEVENLABS_API_KEY,
    platform: 'Google Cloud Run / Node ESM',
    kernel: 'NEURAL-VX-9'
  });
});

// Setup dev server or static file serving
const setupServer = async () => {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files from the build directory
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }
};

setupServer().then(() => {
  const PORT = 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on port ${PORT}`);
  });
});
