const EXAM_TEMPLATES = {
  ielts: {
    label: "IELTS Writing Mock",
    durationSec: 60 * 60,
    tasks: [
      {
        id: "part1",
        title: "Part 1",
        targetWords: 150,
        subtitle: "You should spend about 20 minutes on this task. Write at least 150 words.",
        prompt:
          "The chart below shows the percentage of households in owned and rented accommodation in England and Wales between 1918 and 2011.\n\nSummarise the information by selecting and reporting the main features, and make comparisons where relevant.",
      },
      {
        id: "part2",
        title: "Part 2",
        targetWords: 250,
        subtitle: "You should spend about 40 minutes on this task. Write at least 250 words.",
        prompt:
          "Some people think that governments should invest more money in public transport rather than building new roads.\n\nTo what extent do you agree or disagree with this statement?",
      },
    ],
  },
  multilevel: {
    label: "Multilevel Writing (CEFR)",
    durationSec: 60 * 60,
    tasks: [
      {
        id: "task1_1",
        title: "Task 1.1",
        targetWords: 50,
        subtitle: "Informal letter / email. Write about 50 words.",
        prompt:
          "You recently bought a new phone online, but when it arrived, the screen was cracked. Write a short message to your friend telling them what happened and asking for advice on what to do.",
      },
      {
        id: "task1_2",
        title: "Task 1.2",
        targetWords: 120,
        subtitle: "Formal / Semi-formal letter. Write 120–150 words.",
        prompt:
          "Write a formal email to the customer service manager of the online store explaining the problem with the damaged phone, mentioning your order details, and requesting a replacement or a full refund.",
      },
      {
        id: "task2",
        title: "Task 2",
        targetWords: 180,
        subtitle: "Opinion / Discussion Essay. Write at least 180–200 words.",
        prompt:
          "Nowadays, many young people prefer shopping online rather than visiting traditional stores. What are the advantages and disadvantages of this trend?",
      },
    ],
  },
};

let state = {
  examType: "ielts",
  studentName: "",
  teacherUsername: "",
  activeTaskIndex: 0,
  answers: {},
  customPrompts: {},
  secondsLeft: 3600,
  timerRunning: true,
  timerInterval: null,
  lastResult: null,
};

// DOM Elements
const setupScreen = document.getElementById("setup-screen");
const examScreen = document.getElementById("exam-screen");
const resultModal = document.getElementById("result-modal");

const studentInput = document.getElementById("student-name");
const teacherInput = document.getElementById("teacher-username");
const startExamBtn = document.getElementById("start-exam-btn");

const hdrStudent = document.getElementById("hdr-student");
const hdrExamType = document.getElementById("hdr-exam-type");
const timerDisplay = document.getElementById("timer-display");
const toggleTimerBtn = document.getElementById("toggle-timer-btn");
const changeExamBtn = document.getElementById("change-exam-btn");
const submitExamBtn = document.getElementById("submit-exam-btn");

const subbarTitle = document.getElementById("subbar-title");
const promptDisplay = document.getElementById("prompt-display");
const editPromptBtn = document.getElementById("edit-prompt-btn");
const promptEditorBox = document.getElementById("prompt-editor-box");
const customPromptInput = document.getElementById("custom-prompt-input");
const savePromptBtn = document.getElementById("save-prompt-btn");
const cancelPromptBtn = document.getElementById("cancel-prompt-btn");

const writingTextarea = document.getElementById("writing-textarea");
const wordCountEl = document.getElementById("word-count");
const wordTargetEl = document.getElementById("word-target");
const taskTabsEl = document.getElementById("task-tabs");

// Har safar kirganda ism va ustoz username bo'sh turadi (o'zi yozadi)
studentInput.value = "";
teacherInput.value = "";

document.querySelectorAll(".exam-choice-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".exam-choice-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    state.examType = btn.dataset.exam;
  });
});

startExamBtn.addEventListener("click", () => {
  const sName = studentInput.value.trim() || "O'quvchi";
  const tUser = teacherInput.value.trim();

  state.studentName = sName;
  state.teacherUsername = tUser;

  if (state.examType === "multilevel" && typeof CEFR_REAL_TESTS !== "undefined" && CEFR_REAL_TESTS.length > 0) {
    const picked = CEFR_REAL_TESTS[Math.floor(Math.random() * CEFR_REAL_TESTS.length)];
    EXAM_TEMPLATES.multilevel.tasks[0].prompt = picked.task1_1;
    EXAM_TEMPLATES.multilevel.tasks[1].prompt = picked.task1_2;
    EXAM_TEMPLATES.multilevel.tasks[2].prompt = picked.task2;
  }

  const tpl = EXAM_TEMPLATES[state.examType];
  state.activeTaskIndex = 0;
  state.secondsLeft = tpl.durationSec;
  state.timerRunning = true;

  hdrStudent.textContent = sName;
  hdrExamType.textContent = tpl.label;

  setupScreen.classList.add("hidden");
  examScreen.classList.remove("hidden");

  renderTabs();
  loadTask(0);
  startTimer();
});

changeExamBtn.addEventListener("click", () => {
  clearInterval(state.timerInterval);
  examScreen.classList.add("hidden");
  setupScreen.classList.remove("hidden");
});

function countWords(text) {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

function getPromptForTask(task) {
  const key = `${state.examType}_${task.id}`;
  return state.customPrompts[key] ?? task.prompt;
}

function renderTabs() {
  const tasks = EXAM_TEMPLATES[state.examType].tasks;
  taskTabsEl.innerHTML = "";
  tasks.forEach((t, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "task-tab" + (idx === state.activeTaskIndex ? " active" : "");
    btn.textContent = t.title;
    btn.addEventListener("click", () => {
      saveCurrentAnswer();
      loadTask(idx);
    });
    taskTabsEl.appendChild(btn);
  });
}

function loadTask(idx) {
  state.activeTaskIndex = idx;
  const task = EXAM_TEMPLATES[state.examType].tasks[idx];
  const key = `${state.examType}_${task.id}`;

  subbarTitle.innerHTML = `<strong>${task.title}</strong> — ${task.subtitle}`;
  promptDisplay.textContent = getPromptForTask(task);
  promptEditorBox.classList.add("hidden");
  promptDisplay.classList.remove("hidden");

  writingTextarea.value = state.answers[key] || "";
  wordTargetEl.textContent = `(min ${task.targetWords})`;
  updateWordCount();
  renderTabs();
}

function saveCurrentAnswer() {
  const task = EXAM_TEMPLATES[state.examType].tasks[state.activeTaskIndex];
  const key = `${state.examType}_${task.id}`;
  state.answers[key] = writingTextarea.value;
}

function updateWordCount() {
  wordCountEl.textContent = countWords(writingTextarea.value);
}

writingTextarea.addEventListener("input", () => {
  saveCurrentAnswer();
  updateWordCount();
});

// Custom prompt editing
editPromptBtn.addEventListener("click", () => {
  const task = EXAM_TEMPLATES[state.examType].tasks[state.activeTaskIndex];
  customPromptInput.value = getPromptForTask(task);
  promptDisplay.classList.add("hidden");
  promptEditorBox.classList.remove("hidden");
});

savePromptBtn.addEventListener("click", () => {
  const task = EXAM_TEMPLATES[state.examType].tasks[state.activeTaskIndex];
  const key = `${state.examType}_${task.id}`;
  state.customPrompts[key] = customPromptInput.value.trim() || task.prompt;
  promptDisplay.textContent = state.customPrompts[key];
  promptEditorBox.classList.add("hidden");
  promptDisplay.classList.remove("hidden");
});

cancelPromptBtn.addEventListener("click", () => {
  promptEditorBox.classList.add("hidden");
  promptDisplay.classList.remove("hidden");
});

// Timer
function startTimer() {
  clearInterval(state.timerInterval);
  updateTimerDisplay();
  state.timerInterval = setInterval(() => {
    if (!state.timerRunning) return;
    if (state.secondsLeft > 0) {
      state.secondsLeft--;
      updateTimerDisplay();
    } else {
      clearInterval(state.timerInterval);
    }
  }, 1000);
}

function updateTimerDisplay() {
  const m = Math.floor(state.secondsLeft / 60);
  const s = state.secondsLeft % 60;
  timerDisplay.textContent = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

toggleTimerBtn.addEventListener("click", () => {
  state.timerRunning = !state.timerRunning;
  toggleTimerBtn.textContent = state.timerRunning ? "⏸" : "▶";
});

// Submit Exam
submitExamBtn.addEventListener("click", async () => {
  saveCurrentAnswer();
  const tasks = EXAM_TEMPLATES[state.examType].tasks.map((t) => {
    const key = `${state.examType}_${t.id}`;
    const ans = state.answers[key] || "";
    return {
      id: t.id,
      title: t.title,
      prompt: getPromptForTask(t),
      answer: ans,
      wordCount: countWords(ans),
    };
  });

  const hasAnyText = tasks.some((t) => t.answer.trim().length > 0);
  if (!hasAnyText) {
    alert("Iltimos, kamida bitta qismni yozing!");
    return;
  }

  submitExamBtn.disabled = true;
  submitExamBtn.textContent = "Yuborilmoqda...";

  try {
    const isLocal =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    const apiUrl = isLocal
      ? "/api/submit"
      : "https://writing-mock-bot.onrender.com/api/submit";
    const res = await fetch(apiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        examType: state.examType,
        studentName: state.studentName,
        teacherUsername: state.teacherUsername,
        tasks,
      }),
    });
    const data = await res.json();
    state.lastResult = data;

    document.getElementById("res-exam-id").textContent = data.examId;
    const statusEl = document.getElementById("res-teacher-status");
    if (data.teacherNotified) {
      statusEl.textContent = `✅ Ustozingiz (@${state.teacherUsername.replace(/^@/, "")}) ga Telegram bot orqali yuborildi!`;
      statusEl.style.color = "#2e7d32";
    } else if (state.teacherUsername) {
      statusEl.textContent = `ℹ️ Ustozingiz botga hali /start bosmagan. Ustozingiz botga "${data.examId}" ni yuborib tekshirishi mumkin.`;
      statusEl.style.color = "#d97706";
    } else {
      statusEl.textContent = `ℹ️ Botga "${data.examId}" ni yuborib istalgan vaqtda ko'rishingiz mumkin.`;
      statusEl.style.color = "#5f6368";
    }

    resultModal.classList.remove("hidden");
  } catch (err) {
    // Offline / server o'chiq bo'lganda ham lokal natija va AI promptini yaratib berish
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let code = "";
    for (let i = 0; i < 6; i++) code += chars[Math.floor(Math.random() * chars.length)];
    const examId = "EXAM-" + code;
    const examLabel = state.examType === "ielts" ? "IELTS Writing Mock" : "Multilevel (CEFR) Writing";
    const completed = tasks.filter((t) => t.answer.trim().length > 0);
    const completedNames = completed.map((t) => t.title).join(", ");

    const aiLines = [
      `Sen tajribali, xolis va qattiqqo'l ${examLabel} eksaminatorisan.`,
      "QAT'IY QOIDALAR:",
      "1. Xolis va adolatli bahola. Agar o'quvchi xato yozgan bo'lsa, hech qachon 'zo'r', 'ajoyib' deb maqtama — xatolarni ochiq va aniq ko'rsat.",
      `2. O'quvchi faqat quyidagi qism(lar)ni yozdi: ${completedNames}. FAQAT shu yozilgan qism(lar)ni bahola. Yozilmagan (bo'sh) qismlarni baholama va ular uchun umumiy ballni tushirma.`,
      "3. Har bir yozilgan qism uchun Task Achievement, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy bo'yicha tahlil qil va aniq xatolarni to'g'rilab ber.",
      "4. Oxirida faqat yozilgan qism(lar) asosida realistik ball qo'y.",
      "",
      `O'quvchi: ${state.studentName}`,
      `Imtihon turi: ${examLabel}`,
      `Imtihon ID: ${examId}`,
      "==================================================",
    ];
    completed.forEach((t) => {
      aiLines.push(`\n### ${t.title} (${t.wordCount} so'z)\nSAVOL:\n${t.prompt}\n\nO'QUVCHI JAVOBI:\n${t.answer}\n----------------------------------------`);
    });

    const simpleLines = [
      `IMTIHON NATIJASI (${examLabel})`,
      `Imtihon ID: ${examId}`,
      `O'quvchi: ${state.studentName}`,
      "==================================================",
      ...tasks.map((t) => `\n[${t.title}] — ${t.wordCount} so'z\n${t.answer.trim() || "(Yozilmagan)"}\n----------------------------------------`),
    ];

    state.lastResult = {
      ok: true,
      examId,
      teacherNotified: false,
      aiPrompt: aiLines.join("\n"),
      simpleText: simpleLines.join("\n"),
    };

    document.getElementById("res-exam-id").textContent = examId;
    const statusEl = document.getElementById("res-teacher-status");
    statusEl.textContent = "⚠️ Lokal rejim: Server o'chiq bo'lgani uchun Telegramga yuborilmadi, lekin AI prompti va matnni yuklab olishingiz mumkin.";
    statusEl.style.color = "#d97706";
    resultModal.classList.remove("hidden");
  } finally {
    submitExamBtn.disabled = false;
    submitExamBtn.textContent = "Jo'natish (Submit)";
  }
});

// Modal Actions
document.getElementById("copy-id-btn").addEventListener("click", () => {
  if (!state.lastResult) return;
  navigator.clipboard.writeText(state.lastResult.examId);
  document.getElementById("copy-id-btn").textContent = "Nusxalandi!";
  setTimeout(() => {
    document.getElementById("copy-id-btn").textContent = "Nusxalash";
  }, 1500);
});

document.getElementById("copy-ai-prompt-btn").addEventListener("click", () => {
  if (!state.lastResult) return;
  navigator.clipboard.writeText(state.lastResult.aiPrompt);
  const titleEl = document.querySelector("#copy-ai-prompt-btn .btn-title");
  titleEl.textContent = "✅ Nusxalandi! Endi AI ga tashlang";
  setTimeout(() => {
    titleEl.textContent = "🤖 AI Baholash Promptini Nusxalash";
  }, 2000);
});

function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

document.getElementById("download-ai-txt-btn").addEventListener("click", () => {
  if (!state.lastResult) return;
  downloadTextFile(`${state.lastResult.examId}_AI_Prompt.txt`, state.lastResult.aiPrompt);
});

document.getElementById("download-simple-txt-btn").addEventListener("click", () => {
  if (!state.lastResult) return;
  downloadTextFile(`${state.lastResult.examId}_Writing.txt`, state.lastResult.simpleText);
});

document.getElementById("close-result-btn").addEventListener("click", () => {
  resultModal.classList.add("hidden");
});
