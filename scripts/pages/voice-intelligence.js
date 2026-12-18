/**
 * Voice Intelligence page controller.
 * Supports real uploaded audio playback, synthesized demo telemetry audio via Web Audio API,
 * animated waveform, 4-stage analysis pipeline, and Scan History persistence.
 */

import { initAppShell } from '../../components/app-shell.js';
import { initOwlAssistant } from '../../components/owl-assistant.js';
import { registerPageCleanup } from '../../animations/page-transitions.js';
import { showToast } from '../../components/toast.js';
import { enforceAuthGuard } from '../../services/auth-guard.js';
import { analyzeVoiceInput, VOICE_SAMPLES } from '../../services/voice-analyzer.service.js';
import { el } from '../../utils/dom.js';
import { formatDuration, getRiskMeta } from '../../utils/format.js';

export function mountPage() {
  initAppShell({
    activePage: 'voice-intel',
    pageTitle: 'بومه Voice Intelligence — تحليل التسجيلات الصوتية',
    pageSubtitle: 'ارفع الفويس نوت اللي شاكك فيه، وهنحلله ونراجع محتواه بالعامية المصرية.',
  });
  initOwlAssistant({ pageId: 'voice-intel' });
  enforceAuthGuard();

  const voiceFileInput = document.getElementById('voice-file');
  const dropzone = document.getElementById('voice-dropzone');
  const playToggleBtn = document.getElementById('play-toggle');
  const analyzeBtn = document.getElementById('analyze-voice-btn');
  const waveform = document.getElementById('voice-waveform');
  const waveformProgress = document.getElementById('voice-waveform-progress');
  const timerDisplay = document.getElementById('voice-timer');
  const sampleButtons = document.querySelectorAll('[data-voice-sample]');

  let currentSampleId = 'scam_bank';
  let customFile = null;
  let customAudioUrl = null;
  let htmlAudio = null;
  let audioCtx = null;
  let demoToneInterval = null;
  let playTickInterval = null;
  let pipelineInterval = null;
  let pipelineTimeout = null;
  let isPlaying = false;
  let elapsedSec = 0;
  let totalDemoSec = 42;
  let isAnalyzing = false;
  let unmounted = false;

  const setProgress = (pct) => {
    if (waveformProgress) {
      waveformProgress.style.width = `${Math.max(0, Math.min(100, pct))}%`;
    }
  };

  const setActiveSampleButton = (sampleId) => {
    sampleButtons.forEach((b) => {
      const active = sampleId && b.dataset.voiceSample === sampleId;
      b.classList.toggle('border-primary', active);
      b.classList.toggle('bg-primary/10', active);
      b.classList.toggle('text-primary', active);
    });
  };

  function stopPlayback() {
    isPlaying = false;
    waveform?.classList.remove('owl-waveform-playing');
    if (playTickInterval) {
      clearInterval(playTickInterval);
      playTickInterval = null;
    }
    if (demoToneInterval) {
      clearInterval(demoToneInterval);
      demoToneInterval = null;
    }
    if (htmlAudio) {
      htmlAudio.pause();
    }
    if (playToggleBtn) {
      playToggleBtn.innerHTML = '<span class="material-symbols-outlined text-title-md" aria-hidden="true">play_arrow</span><span>تشغيل</span>';
    }
  }

  function playSynthDemoPulse() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!audioCtx) audioCtx = new AudioCtx();
      if (audioCtx.state === 'suspended') audioCtx.resume();

      const triggerPulse = () => {
        if (!isPlaying || !audioCtx || unmounted) return;
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(240 + Math.random() * 140, audioCtx.currentTime);
        gain.gain.setValueAtTime(0.001, audioCtx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.025, audioCtx.currentTime + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.22);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start();
        osc.stop(audioCtx.currentTime + 0.24);
      };

      triggerPulse();
      demoToneInterval = setInterval(triggerPulse, 520);
    } catch {
      // Web Audio unavailable in restricted context; waveform visual still plays cleanly
    }
  }

  function startPlayback() {
    isPlaying = true;
    waveform?.classList.add('owl-waveform-playing');
    if (playToggleBtn) {
      playToggleBtn.innerHTML = '<span class="material-symbols-outlined text-title-md" aria-hidden="true">pause</span><span>إيقاف</span>';
    }

    if (customAudioUrl) {
      if (!htmlAudio || htmlAudio.src !== customAudioUrl) {
        htmlAudio = new Audio(customAudioUrl);
        htmlAudio.addEventListener('ended', () => {
          stopPlayback();
          setProgress(100);
        });
        htmlAudio.addEventListener('timeupdate', () => {
          if (unmounted || !htmlAudio) return;
          const dur = htmlAudio.duration || 0;
          if (timerDisplay) {
            timerDisplay.textContent = `${formatDuration(htmlAudio.currentTime)} / ${formatDuration(dur)}`;
          }
          if (dur > 0) setProgress((htmlAudio.currentTime / dur) * 100);
        });
      }
      htmlAudio.play().catch(() => {
        showToast('المتصفح منع التشغيل التلقائي — دوس تشغيل تاني.', 'warning');
        stopPlayback();
      });
    } else {
      playSynthDemoPulse();
      playTickInterval = setInterval(() => {
        if (unmounted) {
          clearInterval(playTickInterval);
          return;
        }
        elapsedSec = (elapsedSec + 1) % (totalDemoSec + 1);
        if (timerDisplay) {
          timerDisplay.textContent = `${formatDuration(elapsedSec)} / ${formatDuration(totalDemoSec)}`;
        }
        setProgress((elapsedSec / Math.max(1, totalDemoSec)) * 100);
        if (elapsedSec === 0) stopPlayback();
      }, 1000);
    }
  }

  playToggleBtn?.addEventListener('click', () => {
    if (isPlaying) {
      stopPlayback();
    } else {
      startPlayback();
    }
  });

  function handleAudioFile(file) {
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      showToast('الملف أكبر من 25MB — اختار تسجيل أصغر.', 'error');
      return;
    }
    stopPlayback();
    if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    customFile = file;
    customAudioUrl = URL.createObjectURL(file);
    elapsedSec = 0;
    setProgress(0);
    setActiveSampleButton(null);

    setText('voice-file-name', file.name);
    setText('voice-file-meta', `${(file.size / 1024).toFixed(1)} KB • جاهز للتشغيل والتحليل`);
    if (timerDisplay) timerDisplay.textContent = '00:00';
    showToast('تم تحميل الملف الصوتي! اضغط "حلل التسجيل" لبدء الفحص.', 'success');
  }

  function runVoicePipeline({ saveToHistory = true } = {}) {
    if (isAnalyzing || unmounted) return;
    isAnalyzing = true;
    if (analyzeBtn) analyzeBtn.disabled = true;

    const steps = document.querySelectorAll('.voice-step');
    steps.forEach((s) => {
      s.className = 'voice-step px-gutter-sm py-gutter-xs rounded bg-surface-container-low text-on-surface-variant transition-colors';
    });

    let idx = 0;
    pipelineInterval = setInterval(() => {
      if (unmounted) {
        clearInterval(pipelineInterval);
        return;
      }
      if (idx < steps.length) {
        steps[idx].className = 'voice-step px-gutter-sm py-gutter-xs rounded bg-primary-container text-on-primary-container font-label transition-colors';
        idx++;
      } else {
        clearInterval(pipelineInterval);
        pipelineInterval = null;
        pipelineTimeout = setTimeout(() => {
          if (unmounted) return;
          const res = analyzeVoiceInput({
            sampleId: currentSampleId,
            customFile,
            saveToHistory,
          });
          renderVoiceAnalysis(res);
          isAnalyzing = false;
          if (analyzeBtn) analyzeBtn.disabled = false;
          showToast('خلصنا تحليل التسجيل الصوتي واتضاف لسجل الفحوصات.', 'success');
          window.owlAssistant?.notifyScanComplete({ level: res.level });
        }, 220);
      }
    }, 240);
  }

  analyzeBtn?.addEventListener('click', () => runVoicePipeline({ saveToHistory: true }));

  sampleButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      stopPlayback();
      if (customAudioUrl) {
        URL.revokeObjectURL(customAudioUrl);
        customAudioUrl = null;
      }
      customFile = null;
      currentSampleId = btn.dataset.voiceSample;
      elapsedSec = 0;
      setProgress(0);
      setActiveSampleButton(currentSampleId);
      const sample = VOICE_SAMPLES[currentSampleId];
      totalDemoSec = currentSampleId === 'scam_bank' ? 42 : currentSampleId === 'scam_wallet' ? 28 : 19;
      if (timerDisplay) timerDisplay.textContent = `00:00 / ${formatDuration(totalDemoSec)}`;
      if (sample) renderVoiceAnalysis(sample);
      showToast(`تم تحميل عينة: ${sample?.filename || ''}`, 'info');
    });
  });

  voiceFileInput?.addEventListener('change', () => {
    if (voiceFileInput.files?.[0]) handleAudioFile(voiceFileInput.files[0]);
  });

  if (dropzone) {
    ['dragenter', 'dragover'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.add('owl-dropzone-active');
      });
    });
    ['dragleave', 'drop'].forEach((evt) => {
      dropzone.addEventListener(evt, (e) => {
        e.preventDefault();
        dropzone.classList.remove('owl-dropzone-active');
      });
    });
    dropzone.addEventListener('drop', (e) => {
      const file = e.dataTransfer?.files?.[0];
      if (file) handleAudioFile(file);
    });
  }

  setActiveSampleButton(currentSampleId);
  renderVoiceAnalysis(VOICE_SAMPLES.scam_bank);

  registerPageCleanup(() => {
    unmounted = true;
    stopPlayback();
    if (pipelineInterval) clearInterval(pipelineInterval);
    if (pipelineTimeout) clearTimeout(pipelineTimeout);
    if (customAudioUrl) URL.revokeObjectURL(customAudioUrl);
    if (audioCtx && audioCtx.state !== 'closed') {
      audioCtx.close().catch(() => {});
    }
  });
}

function renderVoiceAnalysis(res) {
  const risk = getRiskMeta(res.level);
  setText('voice-file-name', res.filename);
  setText('voice-file-meta', res.meta);

  const badge = document.getElementById('voice-status-badge');
  if (badge) {
    badge.className = `px-gutter-sm py-gutter-xs rounded-full font-label text-label-sm ${risk.badgeClass}`;
    badge.textContent = res.badgeText;
  }

  const quote = document.getElementById('voice-transcript');
  if (quote) quote.innerHTML = res.transcriptHtml;

  const indicatorsGrid = document.getElementById('voice-indicators-grid');
  if (indicatorsGrid) {
    indicatorsGrid.innerHTML = '';
    for (const item of res.indicators) {
      indicatorsGrid.appendChild(
        el('div', { className: 'p-gutter-sm rounded bg-surface-container-low border border-outline-variant' }, [
          el('span', { className: `font-label text-label-sm text-${item.tone} block`, text: item.label }),
          el('span', { className: 'font-body text-body-sm text-on-surface', text: item.value }),
        ])
      );
    }
  }

  setText('voice-deepfake-score', res.deepfakeScore);
  setText('voice-deepfake-note', res.deepfakeNote);

  const limitsList = document.getElementById('voice-limits-list');
  if (limitsList) {
    limitsList.innerHTML = '';
    for (const liText of res.limits) {
      const li = document.createElement('li');
      li.innerHTML = liText;
      limitsList.appendChild(li);
    }
  }

  const conclusionEl = document.getElementById('voice-conclusion');
  if (conclusionEl) conclusionEl.textContent = res.conclusion;
}

function setText(id, val) {
  const node = document.getElementById(id);
  if (node) node.textContent = val;
}

if (!window.__owlSkipAutoMount) {
  mountPage();
}
