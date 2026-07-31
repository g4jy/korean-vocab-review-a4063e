const data = window.VOCAB_REVIEW_DATA;
const appId = window.FLASHCARD_APP_ID || "korean-flashcards";
const storageKey = `simple-korean-flashcards-progress-v3:${appId}`;
const deviceKey = `simple-korean-flashcards-device-v1:${appId}`;
const appVersion = "2026-07-31.2";

const state = {
  tab: ["study", "known", "unknown", "mastered"].includes(data.initialTab)
    ? data.initialTab
    : "study",
  studyIndex: 0,
  knownIndex: 0,
  unknownIndex: 0,
  masteredIndex: 0,
  revealed: false,
  progress: {},
  deckOrders: {
    study: [],
    known: [],
    unknown: [],
    mastered: [],
  },
  masteredReviewedIds: new Set(),
};

function initialProgress() {
  return Object.fromEntries(data.cards.map((card) => [card.id, defaultProgress(card)]));
}

function defaultProgress(card) {
  const status = card.defaultStatus || "unchecked";
  return normalizeProgressEntry(status);
}

function normalizeProgressEntry(entry) {
  if (entry && typeof entry === "object" && !Array.isArray(entry)) {
    const koToEnKnown = entry.status === "mastered" ? true : Boolean(entry.koToEnKnown);
    const enToKoKnown = entry.status === "mastered" ? true : Boolean(entry.enToKoKnown);
    return {
      status: normalizeStatus(entry.status, koToEnKnown, enToKoKnown),
      koToEnKnown,
      enToKoKnown,
      lastReviewedAt: entry.lastReviewedAt || "",
      lastAction: entry.lastAction || "",
    };
  }
  if (entry === "known") {
    return {
      status: "known",
      koToEnKnown: true,
      enToKoKnown: false,
      lastReviewedAt: "",
      lastAction: "legacy_known_migration",
    };
  }
  if (entry === "mastered") {
    return {
      status: "mastered",
      koToEnKnown: true,
      enToKoKnown: true,
      lastReviewedAt: "",
      lastAction: "legacy_mastered_migration",
    };
  }
  if (entry === "unknown") {
    return {
      status: "unknown",
      koToEnKnown: false,
      enToKoKnown: false,
      lastReviewedAt: "",
      lastAction: "legacy_unknown_migration",
    };
  }
  return {
    status: "unchecked",
    koToEnKnown: false,
    enToKoKnown: false,
    lastReviewedAt: "",
    lastAction: "",
  };
}

function normalizeStatus(status, koToEnKnown, enToKoKnown) {
  if (koToEnKnown && enToKoKnown) return "mastered";
  if (status === "unknown") return "unknown";
  if (koToEnKnown) return "known";
  if (status === "mastered") return "mastered";
  return "unchecked";
}

function loadProgress() {
  try {
    const stored = JSON.parse(localStorage.getItem(storageKey) || "{}");
    const migrated = { ...stored };
    for (const [oldId, newId] of Object.entries(data.progressAliases || {})) {
      if (migrated[oldId] && !migrated[newId]) migrated[newId] = migrated[oldId];
      if (migrated[oldId]) delete migrated[oldId];
    }
    state.progress = initialProgress();
    for (const [cardId, entry] of Object.entries(migrated)) {
      state.progress[cardId] = normalizeProgressEntry(entry);
    }
    if (JSON.stringify(stored) !== JSON.stringify(state.progress)) saveProgress();
  } catch {
    state.progress = initialProgress();
  }
}

function saveProgress() {
  localStorage.setItem(storageKey, JSON.stringify(state.progress));
}

function getDeviceId() {
  let deviceId = localStorage.getItem(deviceKey);
  if (!deviceId) {
    deviceId = `device-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(deviceKey, deviceId);
  }
  return deviceId;
}

function setExportStatus(message) {
  document.getElementById("exportStatus").textContent = message;
}

function configureExportButton() {
  const exportButton = document.getElementById("export");
  const hasEndpoint = Boolean(window.FLASHCARD_EXPORT_ENDPOINT);
  exportButton.textContent = hasEndpoint ? "submit" : "download";
  exportButton.setAttribute(
    "aria-label",
    hasEndpoint ? "Submit progress to teacher" : "Download progress CSV file"
  );
}

function statusCount(status) {
  return data.cards.filter((card) => progressStatus(card.id) === status).length;
}

function uncheckedCards() {
  return data.cards.filter((card) => progressStatus(card.id) === "unchecked");
}

function knownCards() {
  return data.cards.filter((card) => progressStatus(card.id) === "known");
}

function unknownCards() {
  return data.cards.filter((card) => progressStatus(card.id) === "unknown");
}

function masteredCards() {
  return data.cards.filter((card) => progressStatus(card.id) === "mastered");
}

function progressEntry(cardId) {
  const entry = state.progress[cardId];
  if (entry && typeof entry === "object") return entry;
  const normalized = normalizeProgressEntry(entry);
  state.progress[cardId] = normalized;
  return normalized;
}

function progressStatus(cardId) {
  return progressEntry(cardId).status;
}

function currentDeck() {
  let cards = uncheckedCards();
  if (state.tab === "known") cards = knownCards();
  else if (state.tab === "unknown") cards = unknownCards();
  else if (state.tab === "mastered") {
    cards = masteredCards().filter((card) => !state.masteredReviewedIds.has(card.id));
  }

  const order = state.deckOrders[state.tab];
  if (!order.length) return cards;
  const cardsById = new Map(cards.map((card) => [card.id, card]));
  const ordered = order.map((id) => cardsById.get(id)).filter(Boolean);
  const orderedIds = new Set(order);
  return ordered.concat(cards.filter((card) => !orderedIds.has(card.id)));
}

function currentIndex() {
  if (state.tab === "known") return state.knownIndex;
  if (state.tab === "unknown") return state.unknownIndex;
  if (state.tab === "mastered") return state.masteredIndex;
  return state.studyIndex;
}

function setCurrentIndex(value) {
  if (state.tab === "known") state.knownIndex = value;
  else if (state.tab === "unknown") state.unknownIndex = value;
  else if (state.tab === "mastered") state.masteredIndex = value;
  else state.studyIndex = value;
}

function currentCard() {
  const deck = currentDeck();
  if (!deck.length) return null;
  return deck[Math.min(currentIndex(), deck.length - 1)];
}

function switchTab(tab) {
  state.tab = tab;
  state.revealed = false;
  render();
}

function shuffleCurrentDeck() {
  if (state.tab === "mastered") {
    state.masteredReviewedIds.clear();
  }
  const ids = currentDeck().map((card) => card.id);
  const previousIds = [...ids];
  for (let index = ids.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [ids[index], ids[swapIndex]] = [ids[swapIndex], ids[index]];
  }
  if (ids.length > 1 && ids[0] === previousIds[0]) {
    ids.push(ids.shift());
  }
  state.deckOrders[state.tab] = ids;
  setCurrentIndex(0);
  state.revealed = false;
  setExportStatus(
    ids.length > 1
      ? `Shuffled ${ids.length} cards.`
      : state.tab === "mastered" && ids.length === 1
        ? "Restarted 1 mastered card."
        : "This deck has fewer than two cards."
  );
  render();
}

function flipCard() {
  if (!currentCard()) return;
  state.revealed = !state.revealed;
  render();
}

function mark(status) {
  const card = currentCard();
  if (!card) return;
  const oldIndex = currentIndex();
  state.progress[card.id] = nextProgressEntry(card.id, status);
  if (state.tab === "mastered") {
    state.masteredReviewedIds.add(card.id);
  }
  saveProgress();
  const deck = currentDeck();
  if (state.tab === "mastered") {
    setCurrentIndex(Math.min(oldIndex, Math.max(deck.length - 1, 0)));
    state.revealed = false;
    render();
    return;
  }
  const shouldAdvanceWithinSameDeck =
    (state.tab === "known" && progressStatus(card.id) === "known") ||
    (state.tab === "unknown" && progressStatus(card.id) === "unknown") ||
    (state.tab === "mastered" && progressStatus(card.id) === "mastered");
  const nextIndex = shouldAdvanceWithinSameDeck ? oldIndex + 1 : oldIndex;
  setCurrentIndex(Math.min(nextIndex, Math.max(deck.length - 1, 0)));
  state.revealed = false;
  render();
}

function nextProgressEntry(cardId, action) {
  const current = progressEntry(cardId);
  const next = {
    ...current,
    lastReviewedAt: new Date().toISOString(),
  };

  if (state.tab === "known") {
    if (action === "known") {
      next.enToKoKnown = true;
      next.lastAction = "en_to_ko_known";
    } else {
      next.enToKoKnown = false;
      next.lastAction = "en_to_ko_not_known";
    }
    next.status = next.koToEnKnown && next.enToKoKnown ? "mastered" : "known";
    return next;
  }

  if (state.tab === "mastered") {
    const direction = masteredDirection();
    if (action === "known") {
      next.koToEnKnown = true;
      next.enToKoKnown = true;
      next.status = "mastered";
      next.lastAction = `mastered_recap_${direction.replaceAll("-", "_")}_known`;
      return next;
    }

    if (direction === "en-to-ko") {
      next.koToEnKnown = true;
      next.enToKoKnown = false;
      next.status = "known";
      next.lastAction = "mastered_recap_en_to_ko_not_known";
    } else {
      next.koToEnKnown = false;
      next.enToKoKnown = false;
      next.status = "unknown";
      next.lastAction = "mastered_recap_ko_to_en_not_known";
    }
    return next;
  }

  if (action === "known") {
    next.koToEnKnown = true;
    next.lastAction = "ko_to_en_known";
    next.status = next.enToKoKnown ? "mastered" : "known";
    return next;
  }

  next.koToEnKnown = false;
  next.enToKoKnown = false;
  next.lastAction = "ko_to_en_not_known";
  next.status = "unknown";
  return next;
}

function masteredDirection(card = currentCard()) {
  if (!card) return "ko-to-en";
  const orderedIds = state.deckOrders.mastered.length
    ? state.deckOrders.mastered
    : masteredCards().map((item) => item.id);
  const position = orderedIds.indexOf(card.id);
  return Math.max(position, 0) % 2 === 0 ? "ko-to-en" : "en-to-ko";
}

function cardFace(card) {
  if (state.tab === "study") {
    return {
      front: card.term,
      back: card.meaning,
      hiddenHint: "tap to see meaning",
      shownHint: card.exampleKo,
    };
  }
  if (state.tab === "unknown") {
    return {
      front: card.term,
      back: card.meaning,
      hiddenHint: "tap to review meaning",
      shownHint: card.exampleKo,
    };
  }
  if (state.tab === "mastered") {
    if (masteredDirection() === "en-to-ko") {
      return {
        front: card.meaning,
        back: card.term,
        hiddenHint: "recall the Korean, then tap",
        shownHint: card.exampleKo,
      };
    }
    return {
      front: card.term,
      back: card.meaning,
      hiddenHint: "recall the meaning, then tap",
      shownHint: card.exampleKo,
    };
  }
  return {
    front: card.meaning,
    back: card.term,
    hiddenHint: "tap to check Korean",
    shownHint: card.exampleKo,
  };
}

function renderCounter() {
  const unchecked = statusCount("unchecked");
  const known = statusCount("known");
  const unknown = statusCount("unknown");
  const mastered = statusCount("mastered");
  const deck = currentDeck();
  const position = deck.length ? Math.min(currentIndex() + 1, deck.length) : 0;
  document.getElementById("counter").textContent =
    `${position}/${deck.length} | mastered ${mastered} | known ${known} | unknown ${unknown} | left ${unchecked}`;
}

function renderTabs() {
  const unchecked = statusCount("unchecked");
  const known = statusCount("known");
  const unknown = statusCount("unknown");
  const mastered = statusCount("mastered");
  const studyTab = document.getElementById("studyTab");
  const knownTab = document.getElementById("knownTab");
  const unknownTab = document.getElementById("unknownTab");
  const masteredTab = document.getElementById("masteredTab");

  studyTab.textContent = `New Words (${unchecked})`;
  knownTab.textContent = `Known Words (${known})`;
  unknownTab.textContent = `Unknown Words (${unknown})`;
  masteredTab.textContent = `Mastered (${mastered})`;

  studyTab.setAttribute("aria-pressed", state.tab === "study" ? "true" : "false");
  knownTab.setAttribute("aria-pressed", state.tab === "known" ? "true" : "false");
  unknownTab.setAttribute("aria-pressed", state.tab === "unknown" ? "true" : "false");
  masteredTab.setAttribute("aria-pressed", state.tab === "mastered" ? "true" : "false");
}

function renderDeckControls() {
  const deck = currentDeck();
  const mastered = masteredCards();
  const shuffleButton = document.getElementById("shuffle");
  const directionStatus = document.getElementById("directionStatus");
  shuffleButton.disabled =
    state.tab === "mastered" ? mastered.length < 1 : deck.length < 2;
  shuffleButton.textContent =
    state.tab === "mastered" && !deck.length && mastered.length
      ? "Restart shuffled"
      : "Shuffle";
  if (state.tab === "known") {
    directionStatus.textContent = "English to Korean";
  } else if (state.tab === "mastered") {
    if (!deck.length && mastered.length) {
      directionStatus.textContent = "Recap complete";
    } else {
      directionStatus.textContent =
        masteredDirection() === "en-to-ko" ? "English to Korean recap" : "Korean to English recap";
    }
  } else {
    directionStatus.textContent = "Korean to English";
  }
}

function renderActionLabels() {
  const knowButton = document.getElementById("know");
  const unknownButton = document.getElementById("unknown");
  if (state.tab === "known") {
    knowButton.textContent = "I know the Korean";
    unknownButton.textContent = "Review again";
  } else if (state.tab === "mastered") {
    knowButton.textContent = "Still know it";
    unknownButton.textContent = "Review again";
  } else {
    knowButton.textContent = "I know this";
    unknownButton.textContent = "I don't know this";
  }
}

function renderCard() {
  const card = currentCard();
  const cardEl = document.getElementById("card");
  const actions = document.querySelector(".actions");
  if (!card) {
    const actionHadFocus = actions.contains(document.activeElement);
    actions.hidden = true;
    actions.style.display = "none";
    cardEl.removeAttribute("role");
    cardEl.setAttribute("tabindex", "-1");
    if (state.tab === "study") {
      cardEl.innerHTML = '<div class="empty">All new words have been checked.<br>Review known words to finish the Korean recall step.</div>';
    } else if (state.tab === "unknown") {
      cardEl.innerHTML = '<div class="empty">No unknown words now.<br>Words marked as unknown will appear here.</div>';
    } else if (state.tab === "mastered") {
      cardEl.innerHTML = masteredCards().length
        ? '<div class="empty">Mastered recap complete.<br>Use "Restart shuffled" for another pass.</div>'
        : '<div class="empty">No mastered words yet.<br>Know a word in both directions to add it here.</div>';
    } else {
      cardEl.innerHTML = '<div class="empty">No known words waiting now.<br>Words become mastered after this step.</div>';
    }
    if (actionHadFocus) document.getElementById("shuffle").focus();
    return;
  }
  actions.hidden = false;
  actions.style.display = "";
  cardEl.setAttribute("role", "button");
  cardEl.setAttribute("tabindex", "0");
  const face = cardFace(card);
  const frontLang =
    state.tab === "known" || (state.tab === "mastered" && masteredDirection(card) === "en-to-ko")
      ? "en"
      : "ko";
  const backLang = frontLang === "ko" ? "en" : "ko";
  cardEl.innerHTML = `
    <div>
      <div class="front" lang="${frontLang}">${escapeHtml(face.front)}</div>
      ${state.revealed ? `<div class="back" lang="${backLang}">${escapeHtml(face.back)}</div>` : ""}
      <div class="hint" ${state.revealed ? 'lang="ko"' : ""}>${escapeHtml(state.revealed ? face.shownHint : face.hiddenHint)}</div>
    </div>
  `;
}

function render() {
  const deck = currentDeck();
  if (currentIndex() >= deck.length) setCurrentIndex(Math.max(deck.length - 1, 0));
  renderTabs();
  renderCounter();
  renderDeckControls();
  renderActionLabels();
  renderCard();
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function progressRows() {
  return data.cards.map((card, index) => ({
    ...progressEntry(card.id),
    no: index + 1,
    card_id: card.id,
    status: progressStatus(card.id),
    ko_to_en_known: progressEntry(card.id).koToEnKnown,
    en_to_ko_known: progressEntry(card.id).enToKoKnown,
    mastered: progressStatus(card.id) === "mastered",
    last_reviewed_at: progressEntry(card.id).lastReviewedAt,
    last_action: progressEntry(card.id).lastAction,
    korean: card.term,
    raw_term: card.rawTerm,
    english: card.meaning,
    part_of_speech: card.partOfSpeech,
    chapter: card.chapter,
    example_ko: card.exampleKo,
    example_en: card.exampleEn,
    source: card.source,
    central_vocab_id: card.centralVocabId,
    central_topik_level: card.centralTopikLevel,
    fly_level: card.flyLevel,
  }));
}

function buildCsv() {
  const header = [
    "No",
    "Card ID",
    "Status",
    "Korean to English known",
    "English to Korean known",
    "Mastered",
    "Last reviewed at",
    "Last action",
    "Korean",
    "Raw term",
    "English",
    "Part of speech",
    "Chapter",
    "Korean example",
    "English example",
    "Source",
    "Central vocab ID",
    "Central TOPIK level",
    "Fly level",
  ];
  const rows = progressRows().map((row) => [
    row.no,
    row.card_id,
    row.status,
    row.ko_to_en_known,
    row.en_to_ko_known,
    row.mastered,
    row.last_reviewed_at,
    row.last_action,
    row.korean,
    row.raw_term,
    row.english,
    row.part_of_speech,
    row.chapter,
    row.example_ko,
    row.example_en,
    row.source,
    row.central_vocab_id,
    row.central_topik_level,
    row.fly_level,
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

function downloadCsv(message = "Progress file downloaded. Please send the CSV file to your teacher.") {
  const csv = buildCsv();
  const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const stamp = new Date().toISOString().slice(0, 10);
  link.href = url;
  link.download = `${appId}_progress_${stamp}.csv`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  setExportStatus(message);
}

function buildExportPayload(rows = progressRows(), options = {}) {
  const exportedAt = new Date().toISOString();
  const summary = {
    known: statusCount("known"),
    unknown: statusCount("unknown"),
    unchecked: statusCount("unchecked"),
    mastered: statusCount("mastered"),
    total: data.cards.length,
  };
  return {
    schemaVersion: "flashcard-export.v3",
    submissionId:
      options.submissionId ||
      `${window.FLASHCARD_STUDENT_KEY || "student"}-${Date.now().toString(36)}`,
    submissionGroupId: options.submissionGroupId || "",
    batchIndex: options.batchIndex || 1,
    batchCount: options.batchCount || 1,
    changedRowsTotal: options.changedRowsTotal ?? rows.length,
    appId: window.FLASHCARD_APP_ID || "korean-flashcards",
    appVersion,
    studentKey: window.FLASHCARD_STUDENT_KEY || "student",
    exportedAt,
    deckTitle: data.title,
    pageUrl: window.location.href,
    userAgent: navigator.userAgent,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    deviceId: getDeviceId(),
    summary,
    rows,
  };
}

async function exportProgress() {
  const endpoint = window.FLASHCARD_EXPORT_ENDPOINT;
  if (endpoint) {
    const changedRows = progressRows().filter((row) => row.last_reviewed_at);
    if (!changedRows.length) {
      setExportStatus("No new review changes to submit.");
      return;
    }
    const batchSize = 40;
    const batches = [];
    for (let start = 0; start < changedRows.length; start += batchSize) {
      batches.push(changedRows.slice(start, start + batchSize));
    }
    const submissionGroupId =
      `${window.FLASHCARD_STUDENT_KEY || "student"}-${Date.now().toString(36)}`;
    try {
      setExportStatus(`Sending ${changedRows.length} review changes...`);
      for (let index = 0; index < batches.length; index += 1) {
        const payload = buildExportPayload(batches[index], {
          submissionId: `${submissionGroupId}-b${index + 1}of${batches.length}`,
          submissionGroupId,
          batchIndex: index + 1,
          batchCount: batches.length,
          changedRowsTotal: changedRows.length,
        });
        await fetch(endpoint, {
          method: "POST",
          mode: "no-cors",
          headers: {
            "Content-Type": "text/plain;charset=utf-8",
          },
          body: JSON.stringify(payload),
        });
      }
      setExportStatus(
        `Submission request sent for ${changedRows.length} changes. Your teacher will confirm receipt.`
      );
      return;
    } catch {
      downloadCsv("Progress could not be submitted, so a CSV file was downloaded. Please send it to your teacher.");
      return;
    }
  }
  downloadCsv();
}

document.getElementById("studyTab").addEventListener("click", () => switchTab("study"));
document.getElementById("knownTab").addEventListener("click", () => switchTab("known"));
document.getElementById("unknownTab").addEventListener("click", () => switchTab("unknown"));
document.getElementById("masteredTab").addEventListener("click", () => switchTab("mastered"));
document.getElementById("shuffle").addEventListener("click", shuffleCurrentDeck);
document.getElementById("card").addEventListener("click", flipCard);
document.getElementById("card").addEventListener("keydown", (event) => {
  if (event.key === "Enter" || event.key === " ") {
    event.preventDefault();
    flipCard();
  }
});
document.getElementById("know").addEventListener("click", () => mark("known"));
document.getElementById("unknown").addEventListener("click", () => mark("unknown"));
document.getElementById("export").addEventListener("click", exportProgress);

configureExportButton();
loadProgress();
render();
