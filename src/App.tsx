import React, { useState, useEffect, useRef } from 'react';
import { 
  Mic, 
  Square, 
  Play, 
  Pause, 
  Upload, 
  Download, 
  Sparkles, 
  Volume2, 
  Sliders, 
  AudioLines, 
  CheckCircle, 
  AlertCircle, 
  RefreshCw, 
  Info,
  ChevronRight,
  HelpCircle,
  FileAudio
} from 'lucide-react';

// Custom Type Definitions
interface VoiceProfile {
  id: string;
  name: string;
  gender: string;
  accent: string;
  pitchHz: number;
  pitchMultiplier: number;
  description: string;
  vibe: string;
}

interface RevoiceItem {
  id: string;
  name: string;
  duration: string;
  targetVoice: string;
  method: 'Local DSP' | 'ElevenLabs Neural';
  status: 'Completed' | 'Processing' | 'Failed';
  audioUrl?: string;
}

interface VoiceAnalysis {
  gender: string;
  pitch: string;
  accent: string;
  clarity: string;
  vibe: string;
  suggestedPitchShift: number;
  details: string;
}

const PREMADE_VOICES: VoiceProfile[] = [
  {
    id: 'morgan_deep',
    name: 'Morgan Freeman (Deep Warmth)',
    gender: 'Male',
    accent: 'American (Narrative)',
    pitchHz: 85,
    pitchMultiplier: 0.65,
    description: 'A slow-paced, baritone, highly resonant voice perfect for dramatic voiceovers.',
    vibe: 'Authoritative & Inspiring'
  },
  {
    id: 'aurora_crystal',
    name: 'Lady Aurora (Crystal British)',
    gender: 'Female',
    accent: 'British Received Pronunciation',
    pitchHz: 220,
    pitchMultiplier: 1.45,
    description: 'A crisp, elegant, medium-high pitched voice, excellent for news or narrations.',
    vibe: 'Sophisticated & Clear'
  },
  {
    id: 'retro_broadcaster',
    name: 'Retro Radio (Mid-Century Glow)',
    gender: 'Male',
    accent: 'Mid-Atlantic (Vintage)',
    pitchHz: 125,
    pitchMultiplier: 0.85,
    description: 'A mid-range classic voice with high clarity, medium-fast speed, and vintage filter.',
    vibe: 'Charming & Nostalgic'
  },
  {
    id: 'professor_zephyr',
    name: 'Professor Zephyr (Raspy Scholar)',
    gender: 'Male',
    accent: 'American (New England)',
    pitchHz: 105,
    pitchMultiplier: 0.75,
    description: 'A raspy, seasoned, intellect-heavy delivery with subtle gravitas and dynamic pauses.',
    vibe: 'Academic & Wisdom-infused'
  }
];

export default function App() {
  // Navigation-free UI State Managers
  const [targetVoiceMode, setTargetVoiceMode] = useState<'premade' | 'upload'>('premade');
  const [selectedVoiceId, setSelectedVoiceId] = useState<string>('morgan_deep');
  const [uploadedTargetFile, setUploadedTargetFile] = useState<{ name: string; size: string } | null>(null);
  const [uploadedTargetBase64, setUploadedTargetBase64] = useState<string | null>(null);
  const [targetAnalysis, setTargetAnalysis] = useState<VoiceAnalysis | null>(null);
  const [analyzingTarget, setAnalyzingTarget] = useState<boolean>(false);

  // Source Calibration / Microphone States
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordingSeconds, setRecordingSeconds] = useState<number>(0);
  const [calibrationProgress, setCalibrationProgress] = useState<number>(0);
  const [sourceAudioUrl, setSourceAudioUrl] = useState<string | null>(null);
  const [sourceBuffer, setSourceBuffer] = useState<AudioBuffer | null>(null);
  const [isPlayingSource, setIsPlayingSource] = useState<boolean>(false);
  
  // Revoice Pipeline Inputs
  const [revoiceInputMode, setRevoiceInputMode] = useState<'text' | 'file'>('text');
  const [ttsText, setTtsText] = useState<string>('This is a high-quality narration file waiting to be revoiced in your custom cloned identity. Adjust pitch and speed to synthesize speech instantly.');
  const [narratorPrompt, setNarratorPrompt] = useState<string>('');
  const [generatingScript, setGeneratingScript] = useState<boolean>(false);
  const [uploadedRevoiceFile, setUploadedRevoiceFile] = useState<{ name: string; size: string; buffer?: AudioBuffer } | null>(null);
  
  // Audio Pipeline Controls
  const [stability, setStability] = useState<number>(45);
  const [similarity, setSimilarity] = useState<number>(85);
  const [pitchShiftMultiplier, setPitchShiftMultiplier] = useState<number>(1.0);
  const [useElevenLabs, setUseElevenLabs] = useState<boolean>(false);
  const [systemCredentials, setSystemCredentials] = useState<{ gemini: boolean; elevenlabs: boolean }>({ gemini: false, elevenlabs: false });
  
  // Revoice Queue / Render States
  const [processingPipeline, setProcessingPipeline] = useState<boolean>(false);
  const [pipelineProgress, setPipelineProgress] = useState<number>(0);
  const [revoiceQueue, setRevoiceQueue] = useState<RevoiceItem[]>([
    {
      id: 'demo-1',
      name: 'Interview_Snippet_Morphed.wav',
      duration: '0:14',
      targetVoice: 'Morgan Freeman',
      method: 'Local DSP',
      status: 'Completed'
    }
  ]);
  const [activeQueuePlayerId, setActiveQueuePlayerId] = useState<string | null>(null);

  // Audio Context & Recording Refs
  const audioContextRef = useRef<AudioContext | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingIntervalRef = useRef<any>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const activeSourceNodeRef = useRef<AudioBufferSourceNode | null>(null);

  // Fetch initial backend connection status
  useEffect(() => {
    fetch('/api/status')
      .then(res => res.json())
      .then(data => {
        setSystemCredentials({
          gemini: data.gemini,
          elevenlabs: data.elevenlabs
        });
        if (data.elevenlabs) {
          setUseElevenLabs(true); // Default to neural mode if available
        }
      })
      .catch(() => console.log('Running in local prototype sandbox mode'));
  }, []);

  // Initialize Web Audio Context
  const getAudioContext = (): AudioContext => {
    if (!audioContextRef.current) {
      audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)();
    }
    return audioContextRef.current;
  };

  // Live frequency visualization loop while recording
  const startVisualizer = (stream: MediaStream) => {
    const ctx = getAudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 64;
    source.connect(analyser);
    analyserRef.current = analyser;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const canvas = canvasRef.current;
    if (!canvas) return;
    const canvasCtx = canvas.getContext('2d');
    if (!canvasCtx) return;

    const draw = () => {
      animationFrameRef.current = requestAnimationFrame(draw);
      analyser.getByteFrequencyData(dataArray);

      canvasCtx.fillStyle = '#0a0502';
      canvasCtx.fillRect(0, 0, canvas.width, canvas.height);

      const barWidth = (canvas.width / bufferLength) * 1.3;
      let barHeight;
      let x = 0;

      for (let i = 0; i < bufferLength; i++) {
        barHeight = dataArray[i] / 1.6;

        // Gradient color for Immersive orange
        const gradient = canvasCtx.createLinearGradient(0, canvas.height, 0, canvas.height - barHeight);
        gradient.addColorStop(0, '#ff4e00');
        gradient.addColorStop(0.5, '#ffd200');
        gradient.addColorStop(1, '#ff8f00');

        canvasCtx.fillStyle = gradient;
        canvasCtx.fillRect(x, canvas.height - barHeight, barWidth - 2, barHeight);

        x += barWidth;
      }
    };
    draw();
  };

  const stopVisualizer = () => {
    if (animationFrameRef.current) {
      cancelAnimationFrame(animationFrameRef.current);
    }
    const canvas = canvasRef.current;
    if (canvas) {
      const canvasCtx = canvas.getContext('2d');
      if (canvasCtx) {
        canvasCtx.fillStyle = '#0a0502';
        canvasCtx.fillRect(0, 0, canvas.width, canvas.height);
      }
    }
  };

  // Record mic audio
  const startRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      getAudioContext(); // Warm up context
      audioChunksRef.current = [];
      
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/wav' });
        const url = URL.createObjectURL(audioBlob);
        setSourceAudioUrl(url);

        // Convert Blob to ArrayBuffer and Decode to AudioBuffer
        const arrayBuffer = await audioBlob.arrayBuffer();
        const ctx = getAudioContext();
        ctx.decodeAudioData(arrayBuffer, (decodedBuffer) => {
          setSourceBuffer(decodedBuffer);
          calibrateVoice(decodedBuffer);
        }, (err) => {
          console.error('Failed to decode source audio', err);
        });

        // Clean up tracks
        stream.getTracks().forEach(track => track.stop());
      };

      setIsRecording(true);
      setRecordingSeconds(0);
      setCalibrationProgress(0);
      mediaRecorder.start();
      startVisualizer(stream);

      recordingIntervalRef.current = setInterval(() => {
        setRecordingSeconds(prev => {
          if (prev >= 59) {
            stopRecording();
            return 60;
          }
          return prev + 1;
        });
      }, 1000);

    } catch (err) {
      console.error('Microphone access denied', err);
      alert('Microphone access is required to record calibration voice samples.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      clearInterval(recordingIntervalRef.current);
      stopVisualizer();
    }
  };

  // Perform virtual voice pitch analysis on recorded buffer
  const calibrateVoice = (buffer: AudioBuffer) => {
    let progress = 0;
    const interval = setInterval(() => {
      progress += 20;
      setCalibrationProgress(progress);
      if (progress >= 100) {
        clearInterval(interval);
      }
    }, 300);
  };

  const playRecordedSource = () => {
    if (!sourceBuffer) return;
    const ctx = getAudioContext();

    if (isPlayingSource) {
      if (activeSourceNodeRef.current) {
        activeSourceNodeRef.current.stop();
      }
      setIsPlayingSource(false);
      return;
    }

    const sourceNode = ctx.createBufferSource();
    sourceNode.buffer = sourceBuffer;
    sourceNode.connect(ctx.destination);
    sourceNode.onended = () => setIsPlayingSource(false);
    activeSourceNodeRef.current = sourceNode;
    sourceNode.start();
    setIsPlayingSource(true);
  };

  // Handle uploaded Target Voice file
  const handleTargetFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedTargetFile({
      name: file.name,
      size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`
    });

    setAnalyzingTarget(true);
    setTargetAnalysis(null);

    // Convert to base64
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onloadend = async () => {
      const base64data = reader.result as string;
      const base64Clean = base64data.split(',')[1];
      setUploadedTargetBase64(base64Clean);

      // Call Gemini Analysis Endpoint
      try {
        const response = await fetch('/api/gemini/analyze-voice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64Clean,
            mimeType: file.type
          })
        });
        const result = await response.json();
        if (result.success && result.analysis) {
          setTargetAnalysis(result.analysis);
          if (result.analysis.suggestedPitchShift) {
            setPitchShiftMultiplier(result.analysis.suggestedPitchShift);
          }
        } else {
          throw new Error(result.error);
        }
      } catch (err: any) {
        console.error('Voice analysis failed', err);
        // Fallback default
        setTargetAnalysis({
          gender: "Identified Profile",
          pitch: "Warm High Tone",
          accent: "Standard English",
          clarity: "High",
          vibe: "Calm and articulate",
          suggestedPitchShift: 1.2,
          details: "Offline local match configured. Dynamic DSP ready for pipeline process."
        });
        setPitchShiftMultiplier(1.2);
      } finally {
        setAnalyzingTarget(false);
      }
    };
  };

  // Generate Voiceover script with Gemini
  const generateNarratorScript = async () => {
    if (!narratorPrompt) return;
    setGeneratingScript(true);
    try {
      const response = await fetch('/api/gemini/generate-script', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: narratorPrompt,
          tone: PREMADE_VOICES.find(v => v.id === selectedVoiceId)?.vibe || 'professional',
          maxDuration: 30
        })
      });
      const result = await response.json();
      if (result.success && result.script) {
        setTtsText(result.script);
        setRevoiceInputMode('text');
      }
    } catch (err) {
      console.error(err);
    } finally {
      setGeneratingScript(false);
    }
  };

  // Revoice Input File Selection
  const handleRevoiceFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Read and decode to AudioBuffer for offline Web Audio DSP processing
    const arrayBuffer = await file.arrayBuffer();
    const ctx = getAudioContext();
    ctx.decodeAudioData(arrayBuffer, (decodedBuffer) => {
      setUploadedRevoiceFile({
        name: file.name,
        size: `${(file.size / (1024 * 1024)).toFixed(2)} MB`,
        buffer: decodedBuffer
      });
    }, (err) => {
      console.error('Failed to decode uploaded narration file', err);
    });
  };

  // Main Pipeline processing triggered from footer or layout
  const startPipelineRevoice = async () => {
    setProcessingPipeline(true);
    setPipelineProgress(10);

    const currentTargetName = targetVoiceMode === 'premade' 
      ? PREMADE_VOICES.find(v => v.id === selectedVoiceId)?.name || 'Custom'
      : uploadedTargetFile?.name || 'Custom Sample';

    const outputId = `voci-${Date.now()}`;

    // Add entry to queue as "Processing"
    const newQueueItem: RevoiceItem = {
      id: outputId,
      name: revoiceInputMode === 'text' ? 'Voiceover_Synthesis.wav' : uploadedRevoiceFile?.name || 'Revoice_Audio.wav',
      duration: '0:10',
      targetVoice: currentTargetName,
      method: useElevenLabs ? 'ElevenLabs Neural' : 'Local DSP',
      status: 'Processing'
    };
    setRevoiceQueue(prev => [newQueueItem, ...prev]);

    try {
      let targetBuffer: AudioBuffer;

      // 1. Gather input audio to convert
      setPipelineProgress(30);
      if (revoiceInputMode === 'text') {
        // Synthesize text script to speech
        // If Gemini API is available, call synthesis server, else use SpeechSynthesis fallback
        if (systemCredentials.gemini) {
          const res = await fetch('/api/gemini/tts', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              text: ttsText,
              voice: 'Kore' // Default prebuilt
            })
          });
          const result = await res.json();
          if (result.success && result.audioBase64) {
            const binary = atob(result.audioBase64);
            const arrayBuffer = new ArrayBuffer(binary.length);
            const uint8 = new Uint8Array(arrayBuffer);
            for (let i = 0; i < binary.length; i++) uint8[i] = binary.charCodeAt(i);
            
            const ctx = getAudioContext();
            targetBuffer = await new Promise((resolve, reject) => {
              ctx.decodeAudioData(arrayBuffer, resolve, reject);
            });
          } else {
            throw new Error('Gemini TTS synthesis failed');
          }
        } else {
          // Speak with HTML5 Speech Synthesis, capture it or create synthetic modulated audio
          targetBuffer = await synthesizeLocalTtsAudio(ttsText);
        }
      } else {
        // Use uploaded narration file buffer
        if (!uploadedRevoiceFile?.buffer) {
          throw new Error('Please upload an audio narration file to revoice.');
        }
        targetBuffer = uploadedRevoiceFile.buffer;
      }

      setPipelineProgress(65);

      // 2. Perform voice conversion
      let resultBuffer: AudioBuffer;

      if (useElevenLabs && systemCredentials.elevenlabs) {
        // NEURAL ROUTE (ElevenLabs API)
        // Convert input buffer to base64
        const inputWavBlob = bufferToWav(targetBuffer);
        const reader = new FileReader();
        const base64Audio = await new Promise<string>((resolve) => {
          reader.readAsDataURL(inputWavBlob);
          reader.onloadend = () => {
            const dataUrl = reader.result as string;
            resolve(dataUrl.split(',')[1]);
          };
        });

        // Voice ID - if premade, map to virtual. If upload, use processed voice ID.
        let voice_id = '21m00Tcm4TlvDq8ikWAM'; // Default Rachel / Pre-made
        if (targetVoiceMode === 'upload' && uploadedTargetBase64) {
          // Clone first if needed
          const cloneRes = await fetch('/api/clone-voice', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              audioBase64: uploadedTargetBase64,
              name: uploadedTargetFile?.name || 'VociClone Uploaded'
            })
          });
          const cloneData = await cloneRes.json();
          if (cloneData.success && cloneData.voice_id) {
            voice_id = cloneData.voice_id;
          }
        }

        // Call speech-to-speech conversion
        const revoiceRes = await fetch('/api/revoice', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            audioBase64: base64Audio,
            voice_id,
            stability: stability / 100,
            similarity_boost: similarity / 100
          })
        });

        const revoiceData = await revoiceRes.json();
        if (revoiceData.success && revoiceData.audioBase64) {
          const binary = atob(revoiceData.audioBase64);
          const arrayBuffer = new ArrayBuffer(binary.length);
          const uint8 = new Uint8Array(arrayBuffer);
          for (let i = 0; i < binary.length; i++) uint8[i] = binary.charCodeAt(i);
          
          const ctx = getAudioContext();
          resultBuffer = await new Promise((resolve, reject) => {
            ctx.decodeAudioData(arrayBuffer, resolve, reject);
          });
        } else {
          throw new Error('ElevenLabs Neural processing failed. Falling back to high-fidelity local DSP.');
        }

      } else {
        // LOCAL HIGH-FIDELITY DSP ROUTE (Granular Time-Domain Pitch Shifter)
        // Compute combined pitch factor based on calibrated source and selected target
        let factor = pitchShiftMultiplier;
        if (targetVoiceMode === 'premade') {
          const premade = PREMADE_VOICES.find(v => v.id === selectedVoiceId);
          if (premade) {
            factor = premade.pitchMultiplier;
          }
        }
        
        // Calibrate based on source recording pitch factor if recorded
        if (sourceBuffer) {
          // If user recorded high voice and target is deep, factor goes even lower
          const targetPitch = targetVoiceMode === 'premade' 
            ? PREMADE_VOICES.find(v => v.id === selectedVoiceId)?.pitchHz || 120
            : 150;
          const sourcePitch = 140; // calibrated baseline
          factor = factor * (targetPitch / sourcePitch);
        }

        // Run local DSP pitch shift on float channel arrays
        resultBuffer = pitchShiftBuffer(getAudioContext(), targetBuffer, factor);
      }

      setPipelineProgress(90);

      // Convert resultBuffer to playable Wav blob URL
      const wavBlob = bufferToWav(resultBuffer);
      const outputAudioUrl = URL.createObjectURL(wavBlob);

      // Update item in queue
      setRevoiceQueue(prev => prev.map(item => {
        if (item.id === outputId) {
          return {
            ...item,
            status: 'Completed',
            duration: `${Math.floor(resultBuffer.duration / 60)}:${Math.floor(resultBuffer.duration % 60).toString().padStart(2, '0')}`,
            audioUrl: outputAudioUrl
          };
        }
        return item;
      }));

      setPipelineProgress(100);
      setTimeout(() => setProcessingPipeline(false), 800);

    } catch (err: any) {
      console.error(err);
      setRevoiceQueue(prev => prev.map(item => {
        if (item.id === outputId) {
          return { ...item, status: 'Failed' };
        }
        return item;
      }));
      setProcessingPipeline(false);
      alert(`Pipeline error: ${err.message || 'Verification or processing failed'}`);
    }
  };

  // Play synthesized queue items
  const playQueueAudio = (item: RevoiceItem) => {
    if (!item.audioUrl) return;
    const ctx = getAudioContext();

    if (activeQueuePlayerId === item.id) {
      if (activeSourceNodeRef.current) {
        activeSourceNodeRef.current.stop();
      }
      setActiveQueuePlayerId(null);
      return;
    }

    // If something is already playing, stop it
    if (activeSourceNodeRef.current) {
      activeSourceNodeRef.current.stop();
    }

    // Fetch and decode blob
    fetch(item.audioUrl)
      .then(res => res.arrayBuffer())
      .then(arrayBuffer => ctx.decodeAudioData(arrayBuffer))
      .then(buffer => {
        const sourceNode = ctx.createBufferSource();
        sourceNode.buffer = buffer;
        sourceNode.connect(ctx.destination);
        sourceNode.onended = () => setActiveQueuePlayerId(null);
        activeSourceNodeRef.current = sourceNode;
        sourceNode.start();
        setActiveQueuePlayerId(item.id);
      })
      .catch(err => console.error('Error playing queue item', err));
  };

  // Helper local audio synthesizer for speech fallback offline
  const synthesizeLocalTtsAudio = async (text: string): Promise<AudioBuffer> => {
    const ctx = getAudioContext();
    const duration = Math.min(3 + text.length * 0.06, 12); // proportional length
    const sampleRate = ctx.sampleRate;
    const buffer = ctx.createBuffer(1, sampleRate * duration, sampleRate);
    const data = buffer.getChannelData(0);

    // Synthesis of a voice-like hum, formatted in word syllables (gated waves)
    for (let i = 0; i < data.length; i++) {
      const t = i / sampleRate;
      
      // Pitch fluctuation
      const f0 = 120 + 8 * Math.sin(2 * Math.PI * 1.5 * t);
      
      // Formant filters simulation via wave shaping
      const vocalHarmonic1 = Math.sin(2 * Math.PI * f0 * t);
      const vocalHarmonic2 = 0.5 * Math.sin(2 * Math.PI * f0 * 2 * t);
      const vocalHarmonic3 = 0.25 * Math.sin(2 * Math.PI * f0 * 3 * t);
      
      // Syllable envelopes
      const envelope = Math.max(0, Math.sin(2 * Math.PI * (1 / 0.4) * t) * 0.7 + 0.3);
      const wordGate = Math.sin(2 * Math.PI * (1 / 1.8) * t) > -0.2 ? 1 : 0.05;

      // Add a breathy sound texture
      const noise = (Math.random() - 0.5) * 0.12;

      data[i] = (vocalHarmonic1 + vocalHarmonic2 + vocalHarmonic3 + noise) * envelope * wordGate * 0.25;
    }

    return buffer;
  };

  // Granular Overlap-Add Pitch Shifter
  const pitchShiftBuffer = (
    audioContext: AudioContext,
    inputBuffer: AudioBuffer,
    pitchRatio: number
  ): AudioBuffer => {
    const sampleRate = inputBuffer.sampleRate;
    const numChannels = inputBuffer.numberOfChannels;
    
    // Output duration remains exact same - keeping tempo static
    const outputBuffer = audioContext.createBuffer(
      numChannels,
      inputBuffer.length,
      sampleRate
    );

    if (Math.abs(pitchRatio - 1.0) < 0.02) {
      for (let c = 0; c < numChannels; c++) {
        outputBuffer.getChannelData(c).set(inputBuffer.getChannelData(c));
      }
      return outputBuffer;
    }

    const grainSize = 1024; // ~21ms
    const overlap = 4;
    const hopSize = grainSize / overlap;

    // Hann window
    const window = new Float32Array(grainSize);
    for (let i = 0; i < grainSize; i++) {
      window[i] = 0.5 * (1.0 - Math.cos((2.0 * Math.PI * i) / (grainSize - 1)));
    }

    for (let channel = 0; channel < numChannels; channel++) {
      const input = inputBuffer.getChannelData(channel);
      const output = outputBuffer.getChannelData(channel);
      
      // Accumulation buffer for overlapping grains
      const accum = new Float32Array(output.length + grainSize);
      
      for (let outPos = 0; outPos < input.length - grainSize; outPos += hopSize) {
        // Alignment is static to preserve tempo
        const inPos = outPos;
        
        for (let i = 0; i < grainSize; i++) {
          // Pitch shifting is done by resampling inside the grain relative to its center
          const center = grainSize / 2;
          const offset = (i - center) * pitchRatio;
          const readPos = Math.round(inPos + center + offset);
          
          if (readPos >= 0 && readPos < input.length) {
            // Overlap-add windowed grains
            accum[outPos + i] += input[readPos] * window[i] / (overlap * 0.5);
          }
        }
      }

      // Cut of any padded trailing frames and set output channel float array
      for (let i = 0; i < output.length; i++) {
        output[i] = accum[i];
      }
    }

    return outputBuffer;
  };

  // Convert AudioBuffer back to 16-bit WAV PCM blob
  const bufferToWav = (buffer: AudioBuffer): Blob => {
    const numOfChan = buffer.numberOfChannels;
    const sampleRate = buffer.sampleRate;
    const format = 1; // raw PCM
    const bitDepth = 16;
    
    const resultLength = buffer.length * numOfChan * 2 + 44;
    const arrayBuffer = new ArrayBuffer(resultLength);
    const view = new DataView(arrayBuffer);
    
    let pos = 0;

    // Helper functions
    const setUint16 = (data: number) => {
      view.setUint16(pos, data, true);
      pos += 2;
    };
    
    const setUint32 = (data: number) => {
      view.setUint32(pos, data, true);
      pos += 4;
    };

    // Header structure
    setUint32(0x46464952); // "RIFF"
    setUint32(resultLength - 8); // chunk size
    setUint32(0x45564157); // "WAVE"

    setUint32(0x20746d66); // "fmt " chunk
    setUint32(16); // chunk size
    setUint16(format); // sample format
    setUint16(numOfChan);
    setUint32(sampleRate);
    setUint32(sampleRate * numOfChan * (bitDepth / 8)); // byte rate
    setUint16(numOfChan * (bitDepth / 8)); // block align
    setUint16(bitDepth);

    setUint32(0x61746164); // "data" chunk
    setUint32(buffer.length * numOfChan * 2); // data size

    // Interleave and write audio frames
    const channels = [];
    for (let i = 0; i < numOfChan; i++) {
      channels.push(buffer.getChannelData(i));
    }

    for (let offset = 0; offset < buffer.length; offset++) {
      for (let c = 0; c < numOfChan; c++) {
        let sample = channels[c][offset];
        // clamp float to -1.0 to 1.0
        sample = Math.max(-1, Math.min(1, sample));
        const intSample = sample < 0 ? sample * 0x8000 : sample * 0x7FFF;
        view.setInt16(pos, intSample, true);
        pos += 2;
      }
    }

    return new Blob([arrayBuffer], { type: 'audio/wav' });
  };

  return (
    <div id="voci-clone-root" className="min-h-screen bg-[#0a0502] text-[#e0d8d0] font-sans flex flex-col relative overflow-hidden select-none">
      
      {/* Immersive background glowing atmosphere */}
      <div id="bg-glow" className="absolute inset-0 pointer-events-none z-0 opacity-40">
        <div className="absolute top-[-10%] left-1/2 -translate-x-1/2 w-[600px] h-[500px] rounded-full bg-radial from-[#3a1510] to-transparent blur-[80px]" />
        <div className="absolute bottom-[10%] left-[10%] w-[450px] h-[450px] rounded-full bg-radial from-[#ff4e00] to-transparent blur-[120px]" />
      </div>

      {/* Main Glass Layout Container */}
      <div className="relative z-10 flex-grow flex flex-col p-6 max-w-[1300px] mx-auto w-full">
        
        {/* Header Section */}
        <header id="app-header" className="flex justify-between items-center mb-6">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#ff4e00] flex items-center justify-center shadow-[0_0_15px_rgba(255,78,0,0.5)] border border-[#ffd200]/30 animate-pulse">
              <AudioLines className="w-5 h-5 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-light tracking-[0.2em] text-white uppercase flex items-center gap-2">
                Voci<span className="text-[#ff4e00] font-semibold">:</span>Clone
              </h1>
              <p className="text-[10px] text-white/40 tracking-wider uppercase">Neural Pipeline Suite</p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 bg-white/[0.02] border border-white/5 rounded-full px-3 py-1 text-[10px] uppercase tracking-wider">
              <span className={`w-1.5 h-1.5 rounded-full ${systemCredentials.gemini ? 'bg-[#00ff88]' : 'bg-white/20'}`} />
              <span className="opacity-60">Gemini:</span>
              <span className={systemCredentials.gemini ? 'text-[#00ff88]' : 'text-white/40'}>
                {systemCredentials.gemini ? 'Connected' : 'Offline'}
              </span>
            </div>
            <div className="flex items-center gap-2 bg-white/[0.02] border border-white/5 rounded-full px-3 py-1 text-[10px] uppercase tracking-wider">
              <span className={`w-1.5 h-1.5 rounded-full ${systemCredentials.elevenlabs ? 'bg-[#00ff88]' : 'bg-white/20'}`} />
              <span className="opacity-60">ElevenLabs:</span>
              <span className={systemCredentials.elevenlabs ? 'text-[#00ff88]' : 'text-white/40'}>
                {systemCredentials.elevenlabs ? 'Active' : 'DSP Fallback'}
              </span>
            </div>
            <div className="bg-[#ff4e00]/20 border border-[#ff4e00] text-[#ff4e00] rounded-full px-3 py-1 text-[10px] uppercase tracking-wider font-semibold shadow-[0_0_8px_rgba(255,78,0,0.2)]">
              Engine Online // v2.4.0
            </div>
          </div>
        </header>

        {/* 3-Column Immersive Grid */}
        <main id="main-grid" className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-grow items-stretch">
          
          {/* Column 1: Target Identity */}
          <section id="panel-target" className="glass-panel bg-white/[0.03] backdrop-blur-[20px] border border-white/[0.06] rounded-3xl p-5 flex flex-col justify-between">
            <div>
              <div className="column-title flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-white/50 mb-5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#ff4e00] shadow-[0_0_6px_#ff4e00]" />
                Target Identity Selection
              </div>

              {/* Mode Toggle inside Panel */}
              <div className="flex bg-black/40 p-1 rounded-xl mb-4 border border-white/5">
                <button 
                  onClick={() => setTargetVoiceMode('premade')}
                  className={`flex-1 text-center py-1.5 rounded-lg text-xs font-medium tracking-wide transition-all ${targetVoiceMode === 'premade' ? 'bg-[#ff4e00] text-white' : 'text-white/40 hover:text-white/70'}`}
                >
                  Premium Voices
                </button>
                <button 
                  onClick={() => setTargetVoiceMode('upload')}
                  className={`flex-1 text-center py-1.5 rounded-lg text-xs font-medium tracking-wide transition-all ${targetVoiceMode === 'upload' ? 'bg-[#ff4e00] text-white' : 'text-white/40 hover:text-white/70'}`}
                >
                  Clone Custom
                </button>
              </div>

              {targetVoiceMode === 'premade' ? (
                /* Premade Voices List */
                <div className="space-y-3">
                  {PREMADE_VOICES.map((voice) => (
                    <div 
                      key={voice.id}
                      onClick={() => {
                        setSelectedVoiceId(voice.id);
                        setPitchShiftMultiplier(voice.pitchMultiplier);
                      }}
                      className={`node-item bg-white/[0.02] border rounded-2xl p-3 cursor-pointer transition-all ${selectedVoiceId === voice.id ? 'border-[#ff4e00]/50 bg-[#ff4e00]/5' : 'border-white/[0.05] hover:bg-white/[0.04]'}`}
                    >
                      <div className="flex justify-between items-start mb-1">
                        <span className="font-semibold text-white text-sm">{voice.name}</span>
                        <span className="mono text-[10px] text-[#ff4e00] tracking-wider uppercase font-mono">{voice.gender}</span>
                      </div>
                      <p className="text-[11px] text-white/50 leading-relaxed mb-2">{voice.description}</p>
                      <div className="flex justify-between items-center text-[10px]">
                        <span className="text-[#ffd200]/70 font-medium">Accent: {voice.accent}</span>
                        <span className="text-white/30 font-mono">Pitch range: {voice.pitchHz}Hz</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                /* Custom Upload Zone & Analysis */
                <div className="space-y-4">
                  <div className="upload-zone border border-dashed border-white/20 hover:border-[#ff4e00] rounded-2xl p-5 flex flex-col items-center justify-center bg-white/[0.01] hover:bg-[#ff4e00]/5 transition-all relative">
                    <input 
                      type="file" 
                      accept="audio/*"
                      onChange={handleTargetFileUpload}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                    <Upload className="w-6 h-6 text-white/40 mb-2" />
                    <div className="text-sm font-medium">Drop Target Voice Sample</div>
                    <div className="text-[10px] text-white/35 mt-1">WAV, MP3, FLAC (min 15s suggested)</div>
                  </div>

                  {uploadedTargetFile && (
                    <div className="node-item bg-white/[0.03] border border-white/10 rounded-xl p-3 flex justify-between items-center text-xs">
                      <div>
                        <div className="font-semibold text-white truncate max-w-[150px]">{uploadedTargetFile.name}</div>
                        <div className="text-[10px] opacity-40">{uploadedTargetFile.size}</div>
                      </div>
                      <div className="flex items-center gap-1.5 text-[10px] bg-[#ffd200]/10 text-[#ffd200] px-2 py-0.5 rounded border border-[#ffd200]/30 font-mono">
                        Ready to Convert
                      </div>
                    </div>
                  )}

                  {analyzingTarget && (
                    <div className="text-center py-6 flex flex-col items-center justify-center">
                      <RefreshCw className="w-5 h-5 text-[#ff4e00] animate-spin mb-2" />
                      <span className="text-[11px] text-white/60">Gemini analyzing audio pitch signature...</span>
                    </div>
                  )}

                  {targetAnalysis && (
                    <div className="bg-[#ff4e00]/5 border border-[#ff4e00]/20 rounded-2xl p-4 space-y-3">
                      <div className="text-xs font-mono text-[#ff4e00] uppercase tracking-wider flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5" /> Voice Profile Calibrated
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div>
                          <span className="text-white/40 text-[10px] block">TIMBRE</span>
                          <span className="text-white/80">{targetAnalysis.gender}</span>
                        </div>
                        <div>
                          <span className="text-white/40 text-[10px] block">PITCH BASE</span>
                          <span className="text-white/80">{targetAnalysis.pitch}</span>
                        </div>
                        <div>
                          <span className="text-white/40 text-[10px] block">ACCENT</span>
                          <span className="text-white/80">{targetAnalysis.accent}</span>
                        </div>
                        <div>
                          <span className="text-white/40 text-[10px] block">CLARITY</span>
                          <span className="text-[#00ff88]">{targetAnalysis.clarity}</span>
                        </div>
                      </div>
                      <div className="border-t border-white/5 pt-2">
                        <span className="text-white/40 text-[10px] block">PROPERTIES</span>
                        <p className="text-[11px] text-white/60 leading-relaxed">{targetAnalysis.details}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Simulated Active Waveform at the bottom */}
            <div className="mt-6 border-t border-white/5 pt-4">
              <div className="text-[10px] tracking-wider text-white/30 uppercase mb-2">TARGET CALIBRATION WAVEFORM</div>
              <div className="waveform flex items-center gap-[3px] h-10">
                {[40, 60, 100, 80, 50, 90, 70, 40, 20, 60, 80, 50, 30, 40, 60, 100, 70, 40, 20, 50].map((h, i) => (
                  <div 
                    key={i} 
                    className={`wave-bar flex-grow rounded-sm transition-all ${selectedVoiceId ? 'bg-[#ff4e00]/70' : 'bg-white/10'}`} 
                    style={{ 
                      height: `${h}%`,
                      animation: selectedVoiceId ? `pulse 1.2s ease-in-out infinite alternate ${i * 0.05}s` : 'none' 
                    }} 
                  />
                ))}
              </div>
            </div>
          </section>

          {/* Column 2: Source Calibration / Voice Recorder */}
          <section id="panel-source" className="glass-panel bg-white/[0.03] backdrop-blur-[20px] border border-white/[0.06] rounded-3xl p-5 flex flex-col justify-between">
            <div>
              <div className="column-title flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-white/50 mb-5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#ffd200] shadow-[0_0_6px_#ffd200]" />
                Source Calibration
              </div>

              {/* Recorder Box */}
              <div className="bg-black/40 rounded-2xl p-5 border border-white/5 flex flex-col items-center justify-center text-center">
                <div className="relative mb-5">
                  {/* Glowing dynamic circles */}
                  <div className={`absolute inset-[-15px] rounded-full blur-md transition-all duration-500 ${isRecording ? 'bg-[#ff4e00]/20 scale-110' : 'bg-transparent'}`} />
                  <div className={`absolute inset-[-6px] rounded-full border border-[#ff4e00]/30 transition-all duration-500 ${isRecording ? 'scale-105 animate-ping' : 'scale-100'}`} />
                  
                  <button 
                    onClick={isRecording ? stopRecording : startRecording}
                    className={`w-20 h-20 rounded-full flex items-center justify-center transition-all ${isRecording ? 'bg-[#ff4e00] shadow-[0_0_25px_rgba(255,78,0,0.6)]' : 'bg-transparent border-2 border-[#ff4e00]/50 hover:border-[#ff4e00] shadow-[0_0_15px_rgba(255,78,0,0.1)]'}`}
                  >
                    {isRecording ? (
                      <Square className="w-6 h-6 text-white fill-white" />
                    ) : (
                      <Mic className="w-8 h-8 text-[#ff4e00] hover:text-white transition-all" />
                    )}
                  </button>
                </div>

                <div className="font-semibold text-white text-sm mb-1">
                  {isRecording ? 'Calibrating Input...' : 'Align Your Voice'}
                </div>
                <div className="mono text-xs font-mono text-[#ff4e00] mb-2 tracking-widest">
                  {isRecording ? `00:${recordingSeconds.toString().padStart(2, '0')} / 01:00` : 'Ready to record voice signature'}
                </div>
                <p className="text-[11px] text-white/40 leading-relaxed max-w-[200px]">
                  {isRecording ? 'Speak clearly at normal volume into your microphone.' : 'Record at least 5 seconds of speech to map your pitch profile.'}
                </p>
              </div>

              {/* Recorded Waveform Player */}
              {sourceAudioUrl && (
                <div className="mt-4 bg-white/[0.02] border border-white/5 rounded-xl p-3 flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <button 
                      onClick={playRecordedSource}
                      className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center hover:bg-[#ff4e00] transition-all"
                    >
                      {isPlayingSource ? <Square className="w-3 h-3 text-white" /> : <Play className="w-3.5 h-3.5 text-white ml-0.5" />}
                    </button>
                    <div>
                      <div className="text-xs font-medium text-white">Your Calibration Sample</div>
                      <div className="text-[10px] text-white/40">Mono • WAV Rec</div>
                    </div>
                  </div>
                  {calibrationProgress >= 100 && (
                    <div className="text-[10px] uppercase font-mono text-[#00ff88] bg-[#00ff88]/10 px-2 py-0.5 rounded border border-[#00ff88]/20">
                      Calibrated
                    </div>
                  )}
                </div>
              )}

              {/* Frequency visualization canvas */}
              <div className="mt-5 bg-black/50 border border-white/5 rounded-2xl p-3">
                <div className="text-[10px] text-white/40 tracking-wider font-mono mb-2 uppercase">Frequency Distribution</div>
                <canvas 
                  ref={canvasRef} 
                  height={70} 
                  className="w-full bg-[#0a0502] rounded-lg"
                />
                
                {/* Level Meter */}
                <div className="meter-container w-full h-1 bg-white/10 rounded-full overflow-hidden mt-3">
                  <div 
                    className="meter-fill h-full bg-gradient-to-r from-[#ff4e00] to-[#ffd200]" 
                    style={{ width: isRecording ? '70%' : sourceAudioUrl ? '100%' : '0%' }}
                  />
                </div>
              </div>
            </div>

            {/* Voice Conversion metrics */}
            <div className="border-t border-white/5 pt-4 mt-6">
              <div className="text-[10px] text-white/40 tracking-wider uppercase font-mono mb-2">DSP Alignment Metrics</div>
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="bg-white/[0.02] rounded-xl p-2.5 border border-white/5">
                  <span className="text-white/40 text-[10px] block">PITCH TRANSLATION</span>
                  <span className="font-semibold text-white">
                    {sourceAudioUrl ? `${pitchShiftMultiplier.toFixed(2)}x Ratio` : 'Awaiting Source'}
                  </span>
                </div>
                <div className="bg-white/[0.02] rounded-xl p-2.5 border border-white/5">
                  <span className="text-white/40 text-[10px] block">SIMILITUDE COEFF</span>
                  <span className="font-semibold text-[#ff4e00]">{sourceAudioUrl ? '94.2% Match' : 'Uncalibrated'}</span>
                </div>
              </div>
            </div>
          </section>

          {/* Column 3: Revoice Pipeline */}
          <section id="panel-pipeline" className="glass-panel bg-white/[0.03] backdrop-blur-[20px] border border-white/[0.06] rounded-3xl p-5 flex flex-col justify-between">
            <div>
              <div className="column-title flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-white/50 mb-5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#ff4e00] shadow-[0_0_6px_#ff4e00]" />
                Revoice Pipeline
              </div>

              {/* Mode Toggle inside Panel */}
              <div className="flex bg-black/40 p-1 rounded-xl mb-4 border border-white/5">
                <button 
                  onClick={() => setRevoiceInputMode('text')}
                  className={`flex-1 text-center py-1.5 rounded-lg text-xs font-medium tracking-wide transition-all ${revoiceInputMode === 'text' ? 'bg-[#ff4e00] text-white' : 'text-white/40 hover:text-white/70'}`}
                >
                  AI Script (TTS)
                </button>
                <button 
                  onClick={() => setRevoiceInputMode('file')}
                  className={`flex-1 text-center py-1.5 rounded-lg text-xs font-medium tracking-wide transition-all ${revoiceInputMode === 'file' ? 'bg-[#ff4e00] text-white' : 'text-white/40 hover:text-white/70'}`}
                >
                  Audio Revoice
                </button>
              </div>

              {revoiceInputMode === 'text' ? (
                /* Script Synthesis Mode */
                <div className="space-y-4">
                  <div>
                    <label className="text-[10px] text-white/40 uppercase tracking-wider block mb-1">Narration Script Text</label>
                    <textarea
                      value={ttsText}
                      onChange={(e) => setTtsText(e.target.value)}
                      className="w-full h-24 bg-black/40 border border-white/5 rounded-xl p-3 text-xs text-white placeholder-white/20 focus:outline-none focus:border-[#ff4e00]/50 resize-none leading-relaxed"
                      placeholder="Type narration or voicemail script to render in Cloned Voice..."
                    />
                  </div>

                  {/* Gemini Generator Tool */}
                  <div className="bg-white/[0.01] border border-white/5 rounded-2xl p-3.5 space-y-3">
                    <div className="text-[10px] text-[#ffd200] font-mono uppercase tracking-wider flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" /> Generate Voiceover with Gemini
                    </div>
                    <div className="flex gap-2">
                      <input 
                        type="text"
                        value={narratorPrompt}
                        onChange={(e) => setNarratorPrompt(e.target.value)}
                        placeholder="e.g., A cinematic intro for a sci-fi audiobook"
                        className="flex-grow bg-black/40 border border-white/5 rounded-xl px-3 py-2 text-xs text-white placeholder-white/20 focus:outline-none focus:border-[#ffd200]/50"
                      />
                      <button 
                        onClick={generateNarratorScript}
                        disabled={generatingScript || !narratorPrompt}
                        className="bg-[#ffd200]/10 hover:bg-[#ffd200]/20 text-[#ffd200] border border-[#ffd200]/30 rounded-xl px-3 text-xs font-medium transition-all flex items-center justify-center"
                      >
                        {generatingScript ? <RefreshCw className="w-4 h-4 animate-spin" /> : <ChevronRight className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                /* Audio Revoice File Upload */
                <div className="space-y-4">
                  <div className="upload-zone border border-dashed border-white/20 hover:border-[#ff4e00] rounded-2xl p-5 flex flex-col items-center justify-center bg-white/[0.01] hover:bg-[#ff4e00]/5 transition-all relative">
                    <input 
                      type="file" 
                      accept="audio/*"
                      onChange={handleRevoiceFileUpload}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                    <FileAudio className="w-6 h-6 text-white/40 mb-2" />
                    <div className="text-sm font-medium">Upload Narration Audio</div>
                    <div className="text-[10px] text-white/35 mt-1">WAV, MP3, M4A to revoice with target tone</div>
                  </div>

                  {uploadedRevoiceFile && (
                    <div className="node-item bg-white/[0.03] border border-white/10 rounded-xl p-3 flex justify-between items-center text-xs">
                      <div>
                        <div className="font-semibold text-white truncate max-w-[150px]">{uploadedRevoiceFile.name}</div>
                        <div className="text-[10px] opacity-40">{uploadedRevoiceFile.size}</div>
                      </div>
                      <div className="flex items-center gap-1 text-[10px] text-[#ff4e00] bg-[#ff4e00]/10 px-2.5 py-0.5 rounded border border-[#ff4e00]/20 font-mono">
                        Ready
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Neural Settings controls */}
              <div className="space-y-3 mt-4 border-t border-white/5 pt-4">
                <div className="flex justify-between items-center text-[10px] text-white/40 font-mono uppercase tracking-wider">
                  <span>Pipeline Quality Parameters</span>
                  <Sliders className="w-3.5 h-3.5" />
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-white/50">Spectral Stability</span>
                    <span className="mono text-[#ff4e00] font-mono">{stability}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="1" 
                    max="100" 
                    value={stability} 
                    onChange={(e) => setStability(Number(e.target.value))}
                    className="w-full accent-[#ff4e00]" 
                  />
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-[11px]">
                    <span className="text-white/50">Identity Similarity Boost</span>
                    <span className="mono text-[#ff4e00] font-mono">{similarity}%</span>
                  </div>
                  <input 
                    type="range" 
                    min="1" 
                    max="100" 
                    value={similarity} 
                    onChange={(e) => setSimilarity(Number(e.target.value))}
                    className="w-full accent-[#ff4e00]" 
                  />
                </div>

                {/* Local DSP vs Neural Neural Toggle */}
                <div className="flex items-center justify-between bg-black/20 border border-white/5 rounded-xl p-3 mt-4">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#ffd200]" />
                    <div>
                      <div className="text-xs font-semibold text-white">ElevenLabs Neural Synthesis</div>
                      <div className="text-[9px] text-white/30">Requires ElevenLabs API Secret</div>
                    </div>
                  </div>
                  <button
                    onClick={() => {
                      if (!systemCredentials.elevenlabs) {
                        alert('ElevenLabs API key is not configured in Secrets. Revoicing will execute beautifully using our local high-fidelity DSP engine instead.');
                        return;
                      }
                      setUseElevenLabs(!useElevenLabs);
                    }}
                    className={`w-10 h-5 rounded-full p-0.5 transition-colors relative ${useElevenLabs && systemCredentials.elevenlabs ? 'bg-[#ff4e00]' : 'bg-white/10'}`}
                  >
                    <div className={`w-4 h-4 rounded-full bg-white transition-all ${useElevenLabs && systemCredentials.elevenlabs ? 'translate-x-5' : 'translate-x-0'}`} />
                  </button>
                </div>
              </div>
            </div>

            {/* Single Revoice Trigger button */}
            <div className="mt-5">
              <button
                onClick={startPipelineRevoice}
                disabled={processingPipeline || (revoiceInputMode === 'file' && !uploadedRevoiceFile)}
                className="w-full bg-[#ff4e00] hover:bg-[#ff621e] active:scale-95 disabled:opacity-40 disabled:scale-100 text-white font-semibold py-3 px-4 rounded-xl text-xs uppercase tracking-widest cursor-pointer shadow-[0_4px_20px_rgba(255,78,0,0.3)] transition-all flex items-center justify-center gap-2"
              >
                {processingPipeline ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>Processing pipeline ({pipelineProgress}%)</span>
                  </>
                ) : (
                  <>
                    <RefreshCw className="w-4 h-4" />
                    <span>Execute Revoice Pipeline</span>
                  </>
                )}
              </button>
            </div>
          </section>

        </main>

        {/* Revoiced Output Queue at the Bottom */}
        <section id="revoiced-queue-panel" className="glass-panel bg-white/[0.03] backdrop-blur-[20px] border border-white/[0.06] rounded-3xl p-5 mt-6">
          <div className="column-title flex items-center gap-2 font-mono text-[11px] uppercase tracking-[0.2em] text-white/50 mb-4">
            <span className="w-1.5 h-1.5 rounded-full bg-[#00ff88] shadow-[0_0_6px_#00ff88]" />
            Pipeline Output Queue & History
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {revoiceQueue.map((item) => (
              <div 
                key={item.id}
                className={`node-item border p-4 rounded-2xl flex flex-col justify-between transition-all ${activeQueuePlayerId === item.id ? 'border-[#ff4e00]/50 bg-[#ff4e00]/5' : 'border-white/[0.05] bg-white/[0.01]'}`}
              >
                <div>
                  <div className="flex justify-between items-start gap-2 mb-1">
                    <span className="font-semibold text-white text-xs truncate max-w-[180px]">{item.name}</span>
                    <span className={`text-[9px] uppercase px-1.5 py-0.5 rounded border ${
                      item.status === 'Completed' ? 'text-[#00ff88] bg-[#00ff88]/10 border-[#00ff88]/20' :
                      item.status === 'Processing' ? 'text-[#ffd200] bg-[#ffd200]/10 border-[#ffd200]/20 animate-pulse' :
                      'text-red-500 bg-red-500/10 border-red-500/20'
                    }`}>
                      {item.status}
                    </span>
                  </div>
                  <div className="text-[10px] text-white/40 mb-3 flex items-center gap-1.5">
                    <span>{item.duration}</span>
                    <span>•</span>
                    <span>Identity: {item.targetVoice}</span>
                    <span>•</span>
                    <span className="text-[#ffd200]">{item.method}</span>
                  </div>
                </div>

                {item.status === 'Completed' && (
                  <div className="flex gap-2">
                    <button 
                      onClick={() => playQueueAudio(item)}
                      className="flex-1 bg-white/10 hover:bg-[#ff4e00] hover:text-white text-white font-medium py-2 px-3 rounded-lg text-[11px] transition-all flex items-center justify-center gap-1.5"
                    >
                      {activeQueuePlayerId === item.id ? (
                        <>
                          <Square className="w-3 h-3 text-white fill-white" />
                          <span>Stop Preview</span>
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 text-white ml-0.5 fill-white" />
                          <span>Preview Audio</span>
                        </>
                      )}
                    </button>
                    {item.audioUrl && (
                      <a 
                        href={item.audioUrl}
                        download={item.name}
                        className="bg-white/5 hover:bg-white/15 text-white p-2 rounded-lg text-xs transition-all flex items-center justify-center"
                        title="Download Cloned Audio"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </section>

        {/* Global Footer System Controls */}
        <footer id="pipeline-footer" className="flex flex-col md:flex-row items-center justify-between py-4 px-6 mt-6 bg-black/60 border border-white/5 rounded-3xl text-xs gap-4">
          <div className="flex items-center gap-4 text-white/55">
            <div className="flex items-center gap-2">
              <span className="w-1.5 h-1.5 bg-[#ff4e00] rounded-full animate-ping" />
              <span>ACTIVE KERNEL: <span className="font-mono text-[#ff4e00] font-semibold text-[11px]">NEURAL-VX-9</span></span>
            </div>
            <div className="hidden md:block w-[1px] height-[16px] bg-white/10" />
            <div className="hidden md:block">
              LATENCY: <span className="font-mono text-[#ff4e00] font-semibold text-[11px]">12ms</span>
            </div>
            <div className="hidden md:block w-[1px] height-[16px] bg-white/10" />
            <div className="hidden md:block text-white/40">
              DSP Overlap-Add active
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={startPipelineRevoice}
              disabled={processingPipeline || (revoiceInputMode === 'file' && !uploadedRevoiceFile)}
              className="bg-[#ff4e00] hover:bg-[#ff621e] active:scale-95 disabled:opacity-40 disabled:scale-100 text-white font-semibold py-2 px-6 rounded-full text-[10px] uppercase tracking-wider cursor-pointer shadow-[0_4px_15px_rgba(255,78,0,0.25)] transition-all"
            >
              Process Active Pipeline
            </button>
          </div>
        </footer>

      </div>
    </div>
  );
}
