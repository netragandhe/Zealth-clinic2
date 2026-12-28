import { useState, useRef, useEffect, useCallback } from 'react'
import { toast } from 'react-hot-toast'

const LISTENING_PLACEHOLDER = 'Listening... Speak into your microphone.'

/**
 * useVoiceDictation
 * Real-time browser Speech-to-Text hook built on the Web Speech API.
 * Handles mic permission checks without locking the device, auto-restarts on
 * browser silence timeouts while recording, and surfaces clear errors.
 */
export function useVoiceDictation({ defaultLang = 'en-US' } = {}) {
  const [isRecording, setIsRecording] = useState(false)
  const [liveTranscription, setLiveTranscription] = useState('')
  const [dictationLang, setDictationLang] = useState(defaultLang)

  const recognitionRef = useRef(null)
  const isRecordingRef = useRef(false)
  const finalTranscriptRef = useRef('')
  const lastInterimRef = useRef('')
  const transcriptRef = useRef('')
  const restartTimerRef = useRef(null)
  const fatalErrorRef = useRef(false)

  const stopRecognitionEngine = useCallback(() => {
    isRecordingRef.current = false
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current)
      restartTimerRef.current = null
    }
    if (recognitionRef.current) {
      try {
        recognitionRef.current.onresult = null
        recognitionRef.current.onerror = null
        recognitionRef.current.onend = null
        recognitionRef.current.stop()
      } catch (_) {}
      recognitionRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      isRecordingRef.current = false
      if (restartTimerRef.current) {
        clearTimeout(restartTimerRef.current)
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort()
        } catch (_) {}
        recognitionRef.current = null
      }
    }
  }, [])

  const startRecognitionSession = useCallback((lang) => {
    const SpeechRecognition =
      typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)

    if (!SpeechRecognition) {
      toast.error('Speech recognition is not supported in this browser. Please use Google Chrome or Microsoft Edge.')
      isRecordingRef.current = false
      setIsRecording(false)
      setLiveTranscription('')
      return false
    }

    const recognition = new SpeechRecognition()
    recognition.continuous = true
    recognition.interimResults = true
    recognition.lang = lang

    recognition.onstart = () => {
      if (isRecordingRef.current && !transcriptRef.current) {
        setLiveTranscription(LISTENING_PLACEHOLDER)
      }
    }

    recognition.onresult = (event) => {
      let sessionFinal = ''
      let sessionInterim = ''

      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i]?.[0]?.transcript || ''
        if (event.results[i].isFinal) {
          sessionFinal += (sessionFinal ? ' ' : '') + piece.trim()
        } else {
          sessionInterim += (sessionInterim ? ' ' : '') + piece
        }
      }

      if (sessionFinal) {
        finalTranscriptRef.current = [finalTranscriptRef.current, sessionFinal]
          .filter(Boolean)
          .join(' ')
          .trim()
      }

      lastInterimRef.current = sessionInterim.trim()

      const combined = [finalTranscriptRef.current, lastInterimRef.current]
        .filter(Boolean)
        .join(' ')
        .trim()

      if (combined) {
        transcriptRef.current = combined
        setLiveTranscription(combined)
      }
    }

    recognition.onerror = (event) => {
      const errCode = event?.error
      if (errCode === 'no-speech' || errCode === 'aborted') {
        return
      }

      fatalErrorRef.current = true
      stopRecognitionEngine()
      setIsRecording(false)

      if (errCode === 'not-allowed' || errCode === 'service-not-allowed') {
        toast.error('Microphone access is blocked. Please allow microphone permission in your browser.')
      } else if (errCode === 'audio-capture') {
        toast.error('No working microphone found. Please connect a microphone and try again.')
      } else if (errCode === 'network') {
        toast.error('Speech recognition network error. Check your internet connection or try Google Chrome.')
      } else if (errCode === 'language-not-supported') {
        toast.error('Selected dictation language is not supported by your browser.')
      } else {
        toast.error(`Voice dictation error: ${errCode || 'Unable to transcribe audio'}`)
      }
    }

    recognition.onend = () => {
      // Keep listening across browser silence pauses until user clicks Stop & Transcribe
      if (isRecordingRef.current && !fatalErrorRef.current) {
        if (lastInterimRef.current) {
          finalTranscriptRef.current = [finalTranscriptRef.current, lastInterimRef.current]
            .filter(Boolean)
            .join(' ')
            .trim()
          lastInterimRef.current = ''
          transcriptRef.current = finalTranscriptRef.current
        }
        restartTimerRef.current = setTimeout(() => {
          if (isRecordingRef.current && !fatalErrorRef.current) {
            try {
              startRecognitionSession(lang)
            } catch (_) {
              isRecordingRef.current = false
              setIsRecording(false)
            }
          }
        }, 150)
      }
    }

    recognitionRef.current = recognition
    try {
      recognition.start()
      return true
    } catch (err) {
      console.error('SpeechRecognition start failed:', err)
      toast.error('Could not start microphone dictation. Please try again.')
      stopRecognitionEngine()
      setIsRecording(false)
      return false
    }
  }, [stopRecognitionEngine])

  const startDictation = useCallback(async ({ disabled = false, disabledMessage = '' } = {}) => {
    if (disabled) {
      if (disabledMessage) toast.error(disabledMessage)
      return
    }

    const SpeechRecognition =
      typeof window !== 'undefined' && (window.SpeechRecognition || window.webkitSpeechRecognition)
    if (!SpeechRecognition) {
      toast.error('Speech recognition is not supported in this browser. Please use Google Chrome or Microsoft Edge.')
      return
    }

    // Probe microphone permission, then immediately release the stream so SpeechRecognition has clean access
    if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
      try {
        const probeStream = await navigator.mediaDevices.getUserMedia({ audio: true })
        probeStream.getTracks().forEach((track) => track.stop())
        await new Promise((resolve) => setTimeout(resolve, 60))
      } catch (micErr) {
        if (micErr?.name === 'NotAllowedError' || micErr?.name === 'PermissionDeniedError') {
          toast.error('Microphone permission denied. Please allow microphone access in browser settings.')
        } else if (micErr?.name === 'NotFoundError' || micErr?.name === 'DevicesNotFoundError') {
          toast.error('No microphone found. Please plug in or enable your microphone.')
        } else {
          toast.error(`Microphone error: ${micErr?.message || 'Unable to access microphone'}`)
        }
        return
      }
    }

    fatalErrorRef.current = false
    finalTranscriptRef.current = ''
    lastInterimRef.current = ''
    transcriptRef.current = ''
    isRecordingRef.current = true
    setIsRecording(true)
    setLiveTranscription(LISTENING_PLACEHOLDER)

    const started = startRecognitionSession(dictationLang)
    if (started) {
      toast.success('Microphone active! Speak now...')
    }
  }, [dictationLang, startRecognitionSession])

  const stopDictation = useCallback(() => {
    stopRecognitionEngine()
    setIsRecording(false)

    const captured = (transcriptRef.current || '').trim()
    lastInterimRef.current = ''
    if (!captured || captured === LISTENING_PLACEHOLDER) {
      setLiveTranscription('')
      return ''
    }

    setLiveTranscription(captured)
    return captured
  }, [stopRecognitionEngine])

  const toggleDictation = useCallback(
    async ({ onComplete, disabled = false, disabledMessage = '' } = {}) => {
      if (isRecordingRef.current || isRecording) {
        const captured = stopDictation()
        if (onComplete) {
          onComplete(captured)
        }
        return
      }
      await startDictation({ disabled, disabledMessage })
    },
    [isRecording, startDictation, stopDictation]
  )

  return {
    isRecording,
    liveTranscription,
    setLiveTranscription,
    dictationLang,
    setDictationLang,
    startDictation,
    stopDictation,
    toggleDictation,
    listeningPlaceholder: LISTENING_PLACEHOLDER,
  }
}
