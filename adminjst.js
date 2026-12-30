import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";

import {
  getFirestore,
  collection,
  getDocs,
  updateDoc,
  deleteDoc
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";

/* FIREBASE CONFIG */
const firebaseConfig = {
  apiKey: "AIzaSyCvtWhFgdnMX8mXjOeWGrtYQDnHwdFcSa8",
  authDomain: "campusfix-1906.firebaseapp.com",
  projectId: "campusfix-1906",
  storageBucket: "campusfix-1906.firebasestorage.app",
  messagingSenderId: "754041591216",
  appId: "1:754041591216:web:0f6d8b5f28db8dd8d3f275",
  measurementId: "G-2ZT8E73KD9"
};

const firebaseApp = initializeApp(firebaseConfig);
const db = getFirestore(firebaseApp);
const auth = getAuth(firebaseApp);

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({
  prompt: "select_account"
});

const complaintsCollection = collection(db, "complaints");

/* AUTHORIZED ADMIN EMAILS */
const ADMIN_EMAILS = [
  "c.vaofficial0563@gmail.com",
  "campusfix@teampunch.com",
  "teampunchit1styear@gmail.com"
].map(email => email.toLowerCase());

let adminToken = "";
let complaints = [];
let currentPage = "overview";
let selectedComplaintId = null;

const $ = (id) => document.getElementById(id);

/* ADMIN VERIFICATION */
function isAuthorizedEmail(email) {
  return ADMIN_EMAILS.includes(
    String(email || "").toLowerCase()
  );
}

function verifyAdmin(token) {
  const user = auth.currentUser;

  if (
    !user ||
    !token ||
    user.uid !== token ||
    !isAuthorizedEmail(user.email)
  ) {
    throw new Error(
      "Admin login required. Authorized Gmail se login karo."
    );
  }

  return user;
}

/* TOAST MESSAGE */
function showToast(message, isError = false) {
  const toast = $("toast");

  if (!toast) {
    console.log(message);
    return;
  }

  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.add("show");

  clearTimeout(showToast.timer);

  showToast.timer = setTimeout(() => {
    toast.classList.remove("show");
  }, 3200);
}

/* BUTTON LOADING */
function setBusy(button, busy, label) {
  if (!button) return;

  if (busy) {
    if (!button.dataset.originalText) {
      button.dataset.originalText = button.innerHTML;
    }

    button.disabled = true;
    button.textContent = label || "Please wait…";
  } else {
    button.disabled = false;

    if (button.dataset.originalText) {
      button.innerHTML = button.dataset.originalText;
      delete button.dataset.originalText;
    }
  }
}

/* FIND COMPLAINT IN FIRESTORE */
async function findComplaintDocument(token, complaintId) {
  verifyAdmin(token);

  const snapshot = await getDocs(complaintsCollection);

  const match = snapshot.docs.find((item) => {
    const data = item.data();

    return String(data.id) === String(complaintId);
  });

  if (!match) {
    throw new Error("Complaint nahi mili: " + complaintId);
  }

  return match;
}

/* FIREBASE ACTIONS */
async function runServer(functionName, ...args) {
  switch (functionName) {

    /* GOOGLE LOGIN */
    case "adminLogin": {
      const credential = await signInWithPopup(
        auth,
        googleProvider
      );

      const user = credential.user;

      if (!isAuthorizedEmail(user.email)) {
        await signOut(auth);

        throw new Error(
          "Is Google account ko admin access nahi hai. Authorized Gmail select karo."
        );
      }

      return {
        token: user.uid
      };
    }

    /* LOGOUT */
    case "adminLogout": {
      await signOut(auth);
      return true;
    }

    /* LOAD COMPLAINTS */
    case "adminGetComplaints": {
      const token = args[0];

      verifyAdmin(token);

      const snapshot = await getDocs(complaintsCollection);

      return snapshot.docs.map((item) => ({
        ...item.data(),
        _docId: item.id
      }));
    }

    /* UPDATE STATUS */
    case "adminUpdateStatus": {
      const [token, complaintId, status] = args;

      verifyAdmin(token);

      const allowedStatuses = [
        "Pending",
        "In Progress",
        "Resolved"
      ];

      if (!allowedStatuses.includes(status)) {
        throw new Error("Invalid complaint status.");
      }

      const item = await findComplaintDocument(
        token,
        complaintId
      );

      await updateDoc(item.ref, {
        status: status
      });

      return true;
    }

    /* UPDATE COMPLAINT DETAILS */
    case "adminUpdateComplaint": {
      const [token, complaintId, changes] = args;

      verifyAdmin(token);

      if (!changes || typeof changes !== "object") {
        throw new Error("Invalid complaint details.");
      }

      const allowedFields = [
        "title",
        "category",
        "location",
        "priority",
        "description",
        "response"
      ];

      const safeChanges = {};

      allowedFields.forEach((field) => {
        if (Object.prototype.hasOwnProperty.call(changes, field)) {
          safeChanges[field] = changes[field];
        }
      });

      if (Object.keys(safeChanges).length === 0) {
        throw new Error("No valid changes were provided.");
      }

      const item = await findComplaintDocument(
        token,
        complaintId
      );

      await updateDoc(item.ref, safeChanges);

      return true;
    }

    /* DELETE COMPLAINT */
    case "adminDeleteComplaint": {
      const [token, complaintId] = args;

      verifyAdmin(token);

      const item = await findComplaintDocument(
        token,
        complaintId
      );

      await deleteDoc(item.ref);

      return true;
    }

    default:
      throw new Error(
        "Unknown admin action: " + functionName
      );
  }
}

/* GOOGLE ADMIN LOGIN FORM */
const loginForm = $("loginForm");

if (loginForm) {
  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const button = $("loginButton");
    const errorBox = $("loginError");

    if (errorBox) {
      errorBox.textContent = "";
    }

    setBusy(button, true, "Opening Google…");

    try {
      const result = await runServer("adminLogin");

      adminToken = result.token;

      $("loginView")?.classList.add("hidden");
      $("appView")?.classList.remove("hidden");

      await loadComplaints();

      showToast("Admin login successful.");

    } catch (error) {
      console.error("Admin login error:", error);

      if (errorBox) {
        errorBox.textContent =
          error.code === "auth/popup-closed-by-user"
            ? "Google login window band ho gayi. Dobara try karo."
            : error.message || "Google login failed.";
      }

    } finally {
      setBusy(button, false);
    }
  });
}

/* PASSWORD VISIBILITY BUTTON */
$("togglePassword")?.addEventListener("click", () => {
  const input = $("adminPassword");

  if (!input) return;

  input.type =
    input.type === "password" ? "text" : "password";
});

/* LOGOUT BUTTON */
$("logoutButton")?.addEventListener("click", async () => {
  try {
    await runServer("adminLogout", adminToken);
  } catch (error) {
    console.error("Logout error:", error);
    showToast(error.message, true);
  }

  adminToken = "";
  complaints = [];

  $("appView")?.classList.add("hidden");
  $("loginView")?.classList.remove("hidden");

  if ($("loginError")) {
    $("loginError").textContent = "";
  }
});

/* REFRESH AND FILTERS */
$("refreshButton")?.addEventListener(
  "click",
  loadComplaints
);

$("searchInput")?.addEventListener(
  "input",
  renderComplaints
);

$("statusFilter")?.addEventListener(
  "change",
  renderComplaints
);

$("categoryFilter")?.addEventListener(
  "change",
  renderComplaints
);

$("exportButton")?.addEventListener(
  "click",
  exportCSV
);

$("mobileMenu")?.addEventListener("click", () => {
  $("sidebar")?.classList.toggle("open");
});

/* NAVIGATION */
document.querySelectorAll(".nav-item").forEach((button) => {
  button.addEventListener("click", () => {
    currentPage = button.dataset.page;

    document.querySelectorAll(".nav-item").forEach((item) => {
      item.classList.toggle("active", item === button);
    });

    $("sidebar")?.classList.remove("open");

    const overview = currentPage === "overview";

    if ($("pageTitle")) {
      $("pageTitle").textContent = overview
        ? "Overview"
        : "All complaints";
    }

    if ($("breadcrumbCurrent")) {
      $("breadcrumbCurrent").textContent = overview
        ? "Overview"
        : "All complaints";
    }

    if ($("tableHeading")) {
      $("tableHeading").textContent = overview
        ? "Recent complaints"
        : "All complaints";
    }

    if ($("pageSubtitle")) {
      $("pageSubtitle").textContent = overview
        ? "Here’s what’s happening with campus complaints."
        : "Search, review, edit and update submitted complaints.";
    }

    if ($("statusFilter")) {
      $("statusFilter").value = "All";
    }

    renderComplaints();

    if (!overview) {
      $("searchInput")?.focus();
    }
  });
});

/* LOAD COMPLAINTS FROM FIRESTORE */
async function loadComplaints() {
  if (!adminToken) return;

  setBusy($("refreshButton"), true, "Loading…");

  try {
    complaints = await runServer(
      "adminGetComplaints",
      adminToken
    );

    updateStats();
    updateCategoryFilter();
    renderComplaints();

    if ($("lastUpdated")) {
      $("lastUpdated").textContent =
        "Updated " +
        new Date().toLocaleTimeString([], {
          hour: "2-digit",
          minute: "2-digit"
        });
    }

  } catch (error) {
    console.error("Load complaints error:", error);
    showToast(error.message, true);

  } finally {
    setBusy($("refreshButton"), false);
  }
}

/* UPDATE DASHBOARD COUNTS */
function updateStats() {
  const count = (status) =>
    complaints.filter((c) => c.status === status).length;

  if ($("totalStat")) {
    $("totalStat").textContent = complaints.length;
  }

  if ($("pendingStat")) {
    $("pendingStat").textContent = count("Pending");
  }

  if ($("progressStat")) {
    $("progressStat").textContent = count("In Progress");
  }

  if ($("resolvedStat")) {
    $("resolvedStat").textContent = count("Resolved");
  }

  if ($("navTotal")) {
    $("navTotal").textContent = complaints.length;
  }
}

/* CATEGORY FILTER */
function updateCategoryFilter() {
  const select = $("categoryFilter");

  if (!select) return;

  const old = select.value;

  const categories = [
    ...new Set(
      complaints.map((c) => c.category).filter(Boolean)
    )
  ].sort();

  select.innerHTML =
    '<option value="All">All categories</option>';

  categories.forEach((category) => {
    const option = document.createElement("option");

    option.value = category;
    option.textContent = category;

    select.appendChild(option);
  });

  if (categories.includes(old)) {
    select.value = old;
  }
}

/* HTML ESCAPING */
function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[ch]);
}

/* STATUS CSS CLASS */
function statusClass(status) {
  if (status === "Resolved") return "status-resolved";
  if (status === "In Progress") return "status-progress";

  return "status-pending";
}

/* PRIORITY CSS CLASS */
function priorityClass(priority) {
  return "priority-" +
    String(priority || "")
      .toLowerCase()
      .replace(/[^a-z]/g, "");
}

/* FORMAT DATE */
function formatDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? escapeHTML(value)
    : date.toLocaleString([], {
        dateStyle: "medium",
        timeStyle: "short"
      });
}

/* SEARCH AND FILTER COMPLAINTS */
function filteredComplaints() {
  const term = (
    $("searchInput")?.value || ""
  ).trim().toLowerCase();

  const status = $("statusFilter")?.value || "All";
  const category = $("categoryFilter")?.value || "All";

  return complaints.filter((c) => {
    const text = [
      c.id,
      c.title,
      c.category,
      c.location,
      c.description,
      c.priority
    ].join(" ").toLowerCase();

    return (
      text.includes(term) &&
      (status === "All" || c.status === status) &&
      (category === "All" || c.category === category)
    );
  });
}

/* RENDER COMPLAINT TABLE */
function renderComplaints() {
  const body = $("complaintsBody");

  if (!body) return;

  const visible = filteredComplaints();

  if ($("resultCount")) {
    $("resultCount").textContent =
      visible.length +
      (visible.length === 1
        ? " complaint"
        : " complaints");
  }

  if (!visible.length) {
    body.innerHTML =
      '<tr><td colspan="7" class="table-empty">No complaints found.</td></tr>';

    return;
  }

  body.innerHTML = visible.map((c) => `
    <tr>
      <td>
        <button class="complaint-title" data-view="${escapeHTML(c.id)}">
          ${escapeHTML(c.title || "Untitled complaint")}
        </button>
        <span class="complaint-id">${escapeHTML(c.id)}</span>
      </td>

      <td>
        <span class="category-tag">
          ${escapeHTML(c.category || "—")}
        </span>
      </td>

      <td>${escapeHTML(c.location || "—")}</td>

      <td>
        <span class="priority ${priorityClass(c.priority)}">
          ${escapeHTML(c.priority || "—")}
        </span>
      </td>

      <td>${formatDate(c.createdAt)}</td>

      <td>
        <select class="status-select" data-status="${escapeHTML(c.id)}">
          ${["Pending", "In Progress", "Resolved"].map((s) =>
            `<option ${s === c.status ? "selected" : ""}>${s}</option>`
          ).join("")}
        </select>
      </td>

      <td>
        <div class="row-actions">
          <button class="action-btn" data-view="${escapeHTML(c.id)}">View</button>
          <button class="action-btn" data-edit="${escapeHTML(c.id)}">Edit</button>
          <button class="action-btn delete" data-delete="${escapeHTML(c.id)}">Delete</button>
        </div>
      </td>
    </tr>
  `).join("");

  /* STATUS CHANGE */
  body.querySelectorAll("[data-status]").forEach((select) => {
    select.addEventListener("change", async () => {
      const c = complaints.find(
        (item) => String(item.id) === select.dataset.status
      );

      const old = c ? c.status : "Pending";

      select.disabled = true;

      try {
        await runServer(
          "adminUpdateStatus",
          adminToken,
          select.dataset.status,
          select.value
        );

        if (c) {
          c.status = select.value;
        }

        updateStats();
        renderComplaints();

        showToast("Status updated in Firebase.");

      } catch (error) {
        select.value = old;
        showToast(error.message, true);

      } finally {
        select.disabled = false;
      }
    });
  });

  /* VIEW BUTTONS */
  body.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      showDetails(button.dataset.view);
    });
  });

  /* EDIT BUTTONS */
  body.querySelectorAll("[data-edit]").forEach((button) => {
    button.addEventListener("click", () => {
      openEdit(button.dataset.edit);
    });
  });

  /* DELETE BUTTONS */
  body.querySelectorAll("[data-delete]").forEach((button) => {
    button.addEventListener("click", () => {
      deleteComplaint(button.dataset.delete);
    });
  });
}

/* COMPLAINT DETAILS */
function showDetails(id) {
  const c = complaints.find(
    (item) => String(item.id) === String(id)
  );

  if (!c) return;

  selectedComplaintId = id;

  if ($("detailTitle")) {
    $("detailTitle").textContent =
      c.title || "Complaint details";
  }

  const fields = [
    ["Complaint ID", c.id],
    ["Category", c.category],
    ["Location", c.location],
    ["Priority", c.priority],
    ["Status", c.status],
    ["Submitted", formatDate(c.createdAt)],
    ["Description", c.description, true],
    ["Admin response", c.response, true]
  ];

  // New student submissions store files in c.attachments as {name, type, size, data}.
  // Keep support for older records that used attachmentLinks.
  const fileAttachments = Array.isArray(c.attachments) ? c.attachments : [];
  const attachmentCards = fileAttachments.map((file, i) => {
    const name = escapeHTML(file?.name || `Attachment ${i + 1}`);
    const type = String(file?.type || "").toLowerCase();
    const data = typeof file?.data === "string" ? file.data : "";
    const isImage = type.startsWith("image/") || data.startsWith("data:image/");
    if (!data) return `<div class="admin-attachment"><span>${name}</span><small>File data unavailable</small></div>`;

    if (isImage) {
      return `<div class="admin-attachment admin-attachment-image">
        <a href="${escapeHTML(data)}" target="_blank" rel="noopener noreferrer" aria-label="Open ${name} in full size">
          <img class="admin-attachment-preview" src="${escapeHTML(data)}" alt="${name}" loading="lazy">
        </a>
        <a href="${escapeHTML(data)}" target="_blank" rel="noopener noreferrer">${name} · View full size</a>
      </div>`;
    }

    return `<div class="admin-attachment"><span>${name}</span>
      <a href="${escapeHTML(data)}" target="_blank" rel="noopener noreferrer">Open / download file</a>
    </div>`;
  }).join("");

  const legacyAttachments = typeof c.attachmentLinks === "string"
    ? c.attachmentLinks.split(", ").filter(Boolean).map((url, i) =>
        `<a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">Open attachment ${i + 1}</a>`
      ).join("")
    : "";
  const attachments = [attachmentCards, legacyAttachments].filter(Boolean).join("") ||
    '<span class="muted">No attachments</span>';

  if ($("detailContent")) {
    $("detailContent").innerHTML =
      fields.map(([label, value, full]) =>
        `<div class="detail-field ${full ? "full" : ""}">
          <span>${escapeHTML(label)}</span>
          <p>${escapeHTML(value || "—")}</p>
        </div>`
      ).join("") +
      `<div class="detail-field full">
        <span>Attachments</span>
        <div class="attachment-links">${attachments}</div>
      </div>`;
  }

  $("detailModal")?.classList.remove("hidden");
}

/* EDIT FROM DETAILS */
$("editDetailButton")?.addEventListener("click", () => {
  $("detailModal")?.classList.add("hidden");

  if (selectedComplaintId) {
    openEdit(selectedComplaintId);
  }
});

/* CLOSE DETAILS MODAL */
document.querySelectorAll("[data-close-modal]").forEach((button) => {
  button.addEventListener("click", () => {
    $("detailModal")?.classList.add("hidden");
  });
});

/* CLOSE EDIT MODAL */
document.querySelectorAll("[data-close-edit]").forEach((button) => {
  button.addEventListener("click", () => {
    $("editModal")?.classList.add("hidden");
  });
});

/* OPEN EDIT FORM */
function openEdit(id) {
  const c = complaints.find(
    (item) => String(item.id) === String(id)
  );

  if (!c) return;

  $("editId").value = c.id;
  $("editTitleInput").value = c.title || "";
  $("editCategory").value = c.category || "";
  $("editLocation").value = c.location || "";
  $("editPriority").value = c.priority || "Medium";
  $("editStatus").value = c.status || "Pending";
  $("editDescription").value = c.description || "";
  $("editResponse").value = c.response || "";
  $("editError").textContent = "";

  $("editModal")?.classList.remove("hidden");
}

/* SAVE EDIT FORM */
$("editForm")?.addEventListener("submit", async (event) => {
  event.preventDefault();

  const id = $("editId").value;

  const updates = {
    title: $("editTitleInput").value.trim(),
    category: $("editCategory").value.trim(),
    location: $("editLocation").value.trim(),
    priority: $("editPriority").value,
    description: $("editDescription").value.trim(),
    response: $("editResponse").value.trim()
  };

  const button = $("saveEditButton");

  setBusy(button, true, "Saving…");

  if ($("editError")) {
    $("editError").textContent = "";
  }

  try {
    await runServer(
      "adminUpdateComplaint",
      adminToken,
      id,
      updates
    );

    await runServer(
      "adminUpdateStatus",
      adminToken,
      id,
      $("editStatus").value
    );

    $("editModal")?.classList.add("hidden");

    await loadComplaints();

    showToast("Complaint saved to Firebase.");

  } catch (error) {
    console.error("Edit complaint error:", error);

    if ($("editError")) {
      $("editError").textContent =
        error.message || "Could not save changes.";
    }

  } finally {
    setBusy(button, false);
  }
});

/* DELETE COMPLAINT */
async function deleteComplaint(id) {
  const c = complaints.find(
    (item) => String(item.id) === String(id)
  );

  if (
    !c ||
    !confirm(`Delete complaint ${id}? This cannot be undone.`)
  ) {
    return;
  }

  try {
    await runServer(
      "adminDeleteComplaint",
      adminToken,
      id
    );

    complaints = complaints.filter(
      (item) => String(item.id) !== String(id)
    );

    updateStats();
    updateCategoryFilter();
    renderComplaints();

    showToast("Complaint deleted from Firebase.");

  } catch (error) {
    console.error("Delete complaint error:", error);
    showToast(error.message, true);
  }
}

/* EXPORT CSV */
function exportCSV() {
  const rows = filteredComplaints();

  if (!rows.length) {
    showToast("There are no complaints to export.", true);
    return;
  }

  const headers = [
    "Complaint ID",
    "Title",
    "Category",
    "Location",
    "Priority",
    "Description",
    "Status",
    "Created At",
    "Attachment Links"
  ];

  const quote = (value) =>
    '"' + String(value ?? "").replace(/"/g, '""') + '"';

  const csv = [
    headers,
    ...rows.map((c) => [
      c.id,
      c.title,
      c.category,
      c.location,
      c.priority,
      c.description,
      c.status,
      c.createdAt,
      (Array.isArray(c.attachments) ? c.attachments.map(file => file?.name).filter(Boolean).join("; ") : c.attachmentLinks) || ""
    ])
  ]
    .map((row) => row.map(quote).join(","))
    .join("\r\n");

  const blob = new Blob(["\ufeff" + csv], {
    type: "text/csv;charset=utf-8;"
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");

  a.href = url;
  a.download = "campusfix-complaints.csv";
  a.click();

  URL.revokeObjectURL(url);

  showToast("CSV export prepared.");
}