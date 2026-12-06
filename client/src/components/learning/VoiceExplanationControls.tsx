import { AlertCircle, Keyboard, Mic, MicOff, Square } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Badge } from '../ui/Badge';
import { Button } from '../ui/Button';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstanceLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

interface VoiceExplanationControlsProps {
  disabled?: boolean;
  onAppendFinalTranscript: (finalText: string) => void;
}

export function VoiceExplanationControls({
  disabled = false,
  onAppendFinalTranscript,
}: VoiceExplanationControlsProps) {
  const speechCtor = getSpeechRecognitionCtor();
  const isSupported = speechCtor !== null;

  const [inputMode, setInputMode] = useState<'type' | 'speak'>('type');
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const onAppendRef = useRef(onAppendFinalTranscript);
  onAppendRef.current = onAppendFinalTranscript;

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore cleanup errors
        }
        recognitionRef.current = null;
      }
    };
  }, []);

  const stopListening = () => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
    }
    setIsListening(false);
    setInterimTranscript('');
  };

  const startListening = () => {
    if (!speechCtor || disabled || isListening) {
      return;
    }

    setVoiceError(null);
    setInterimTranscript('');

    try {
      const recognition = new speechCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang =
        typeof navigator !== 'undefined' && navigator.language
          ? navigator.language
          : 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event) => {
        let interim = '';
        let finalized = '';
        for (let i = event.resultIndex; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalized += text;
          } else {
            interim += text;
          }
        }
        setInterimTranscript(interim.trim());
        if (finalized.trim()) {
          onAppendRef.current(finalized.trim());
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        setInterimTranscript('');
        switch (event.error) {
          case 'not-allowed':
          case 'service-not-allowed':
            setVoiceError(
              'Microphone permission was denied. Allow microphone access in your browser or continue typing your explanation below.',
            );
            break;
          case 'no-speech':
            setVoiceError(
              'No speech was detected. Click Start Speaking to try again or type your explanation below.',
            );
            break;
          case 'audio-capture':
            setVoiceError(
              'No microphone was found on this device. You can type your explanation below.',
            );
            break;
          case 'network':
            setVoiceError(
              'Browser speech recognition could not reach its recognition service. You can continue typing below.',
            );
            break;
          default:
            setVoiceError(
              'Voice recognition stopped unexpectedly. Your captured text is preserved below—continue typing or try again.',
            );
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        setInterimTranscript('');
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceError(
        'Could not start browser speech recognition. Please type your explanation below.',
      );
    }
  };

  return (
    <div className="space-y-3 rounded-[var(--radius-md)] border border-border-subtle bg-surface-elevated p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="group"
          aria-label="Choose explanation input mode"
          className="inline-flex rounded-[var(--radius-sm)] border border-border-strong bg-surface p-0.5"
        >
          <button
            type="button"
            aria-pressed={inputMode === 'type'}
            onClick={() => {
              if (isListening) stopListening();
              setInputMode('type');
            }}
            className={`inline-flex items-center gap-1.5 rounded-[calc(var(--radius-sm)-2px)] px-3 py-1.5 text-xs font-semibold transition-colors ${
              inputMode === 'type'
                ? 'bg-violet text-white'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Type explanation</span>
          </button>

          <button
            type="button"
            aria-pressed={inputMode === 'speak'}
            onClick={() => setInputMode('speak')}
            className={`inline-flex items-center gap-1.5 rounded-[calc(var(--radius-sm)-2px)] px-3 py-1.5 text-xs font-semibold transition-colors ${
              inputMode === 'speak'
                ? 'bg-violet text-white'
                : 'text-text-secondary hover:text-text-primary'
            }`}
          >
            <Mic className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Speak explanation</span>
          </button>
        </div>

        {isListening ? (
          <Badge tone="coral">
            <span
              className="h-2 w-2 animate-pulse rounded-full bg-coral"
              aria-hidden="true"
            />
            <span>Listening…</span>
          </Badge>
        ) : null}
      </div>

      {inputMode === 'speak' ? (
        !isSupported ? (
          <div className="flex items-start gap-2 text-xs text-text-secondary">
            <MicOff
              className="mt-0.5 h-4 w-4 shrink-0 text-text-muted"
              aria-hidden="true"
            />
            <p>
              Voice recognition is not supported in this browser. You can type
              your explanation directly in the editor below.
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-xs leading-relaxed text-text-secondary">
              <strong className="text-text-primary">Privacy notice:</strong>{' '}
              Browser speech recognition may use your browser vendor&apos;s
              remote speech service to transcribe your voice. Gaptera does not
              store raw audio—only the editable text transcript you submit is
              evaluated for conceptual understanding.
            </p>

            <div className="flex flex-wrap items-center gap-2.5">
              {!isListening ? (
                <Button
                  type="button"
                  variant="primary"
                  size="sm"
                  disabled={disabled}
                  onClick={startListening}
                >
                  <Mic className="h-4 w-4" aria-hidden="true" />
                  <span>Start speaking</span>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={stopListening}
                >
                  <Square className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Stop speaking</span>
                </Button>
              )}
              <span className="text-xs text-text-muted">
                Review and edit your transcript below before submitting.
              </span>
            </div>

            {interimTranscript ? (
              <div
                aria-live="polite"
                className="rounded-[var(--radius-sm)] border border-violet-border bg-surface-violet/50 px-3 py-2 text-xs italic text-text-secondary"
              >
                Hearing: &ldquo;{interimTranscript}&rdquo;
              </div>
            ) : null}

            {voiceError ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[var(--radius-sm)] border border-coral-border bg-surface-coral px-3 py-2 text-xs text-coral-ink"
              >
                <AlertCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0"
                  aria-hidden="true"
                />
                <span>{voiceError}</span>
              </div>
            ) : null}
          </div>
        )
      ) : null}
    </div>
  );
}
