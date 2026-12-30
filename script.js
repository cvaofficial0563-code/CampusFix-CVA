import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
  getFirestore, collection, addDoc, getDocs, query, orderBy,onSnapshot, where
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";
import {
  getAuth, signInAnonymously, onAuthStateChanged 
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCvtWhFgdnMX8mXjOeWGrtYQDnHwdFcSa8",
  authDomain: "campusfix-1906.firebaseapp.com",
  projectId: "campusfix-1906",
  storageBucket: "campusfix-1906.firebasestorage.app",
  messagingSenderId: "754041591216",
  appId: "1:754041591216:web:0f6d8b5f28db8dd8d3f275",
  measurementId: "G-2ZT8E73KD9"
};

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
const complaintsCollection = collection(db, "complaints");
const STORAGE_KEY = "campusfix_complaints_v1";
const $ = id => document.getElementById(id);

let complaints = [];
let selectedFiles = [];

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, ch => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  })[ch]);
}

function formatDate(value) {
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? "" :
    d.toLocaleString([], { dateStyle:"medium", timeStyle:"short" });
}

function statusClass(status) {
  return status === "Resolved" ? "resolved" :
    status === "In Progress" ? "progress" : "pending";
}

function fileSizeLabel(size) {
  return (Number(size || 0) / 1024).toFixed(1) + " KB";
}

function loadLocalComplaints() {
  try {
    const data = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

function renderSelectedFiles() {
  $("fileList").innerHTML = "";
  selectedFiles.forEach((file, index) => {
    const item = document.createElement("div");
    item.className = "file-item";

    const info = document.createElement("div");
    info.className = "file-info";
    info.textContent = "📎 " + file.name + " (" + fileSizeLabel(file.size) + ")";

    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "remove-file";
    remove.textContent = "✕ Remove";
    remove.addEventListener("click", () => {
      selectedFiles.splice(index, 1);
      $("fileError").textContent = "";
      renderSelectedFiles();
    });

    item.append(info, remove);
    $("fileList").appendChild(item);
  });
  $("complaintFile").required = selectedFiles.length === 0;
}

$("complaintFile").addEventListener("change", function () {
  $("fileError").textContent = "";
  const incoming = Array.from(this.files);
  const invalid = incoming.find(file => file.size < 10 * 1024 || file.size > 1024 * 1024);

  if (invalid) {
    $("fileError").textContent =
      '"' + invalid.name + '" is not allowed. Each file must be between 10 KB and 1 MB.';
    this.value = "";
    return;
  }

  incoming.forEach(file => {
    const duplicate = selectedFiles.some(existing =>
      existing.name === file.name &&
      existing.size === file.size &&
      existing.lastModified === file.lastModified
    );
    if (!duplicate) selectedFiles.push(file);
  });

  this.value = "";
  renderSelectedFiles();
});

function fileToDataURL(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({
      name: file.name,
      type: file.type || "application/octet-stream",
      size: file.size,
      data: reader.result
    });
    reader.onerror = () => reject(new Error("Could not read file: " + file.name));
    reader.readAsDataURL(file);
  });
}

function render() {
  $("totalCount").textContent = complaints.length;
  $("pendingCount").textContent = complaints.filter(c =>
    c.status === "Pending" || c.status === "In Progress"
  ).length;
  $("resolvedCount").textContent =
    complaints.filter(c => c.status === "Resolved").length;

  const term = $("search").value.trim().toLowerCase();
  const filter = $("filter").value;
  const visible = complaints.filter(c => {
    const text = [c.title, c.category, c.location, c.description, c.id]
      .join(" ").toLowerCase();
    return text.includes(term) && (filter === "All" || c.status === filter);
  });

  if (!visible.length) {
    $("complaintList").innerHTML =
      '<div class="empty"><strong>No complaints found</strong>Submit a new complaint or change your search/filter.</div>';
    return;
  }

  $("complaintList").innerHTML = visible.map(c => {
    const attachments = Array.isArray(c.attachments) ? c.attachments : [];
    const attachmentHTML = attachments.length ? `
      <div class="complaint-attachments">
        ${attachments.map(file => {
          const safeName = escapeHTML(file.name || "attachment");
          const data = typeof file.data === "string" ? file.data : "";
          const isImage = (file.type || "").startsWith("image/") &&
            data.startsWith("data:image/");
          const preview = isImage
            ? `<a href="${data}" target="_blank" rel="noopener noreferrer"><img class="attachment-preview" src="${data}" alt="${safeName}"></a>`
            : `<div class="attachment-file-icon" aria-hidden="true">📄</div>`;
          return `<div class="complaint-attachment">
            ${preview}
            <div class="attachment-info">
              <strong>${safeName}</strong>
              <small>${fileSizeLabel(file.size)}</small>
              <div class="attachment-links">
                ${data ? `<a href="${data}" target="_blank" rel="noopener noreferrer">Open</a>
                <a href="${data}" download="${safeName}">Download</a>` : ""}
              </div>
            </div>
          </div>`;
        }).join("")}
      </div>` : "";

    return `<article class="complaint">
      <div class="complaint-top">
        <div>
          <h4>${escapeHTML(c.title)}</h4>
          <div class="meta">ID: ${escapeHTML(c.id)} · ${escapeHTML(c.category)} · ${escapeHTML(c.location)}<br>
          ${escapeHTML(formatDate(c.createdAt))} · Priority: ${escapeHTML(c.priority)}</div>
        </div>
        <span class="status ${statusClass(c.status)}">${escapeHTML(c.status)}</span>
      </div>
      <p class="desc">${escapeHTML(c.description)}</p>
      ${c.response && String(c.response).trim() ? `<div class="admin-response"><strong>Admin response</strong><p>${escapeHTML(c.response)}</p></div>` : ""}
      ${attachmentHTML}
    </article>`;
  }).join("");
}

$("complaintForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("fileError").textContent = "";

  if (!selectedFiles.length) {
    $("fileError").textContent =
      "Please select at least one file. Each file must be between 10 KB and 1 MB.";
    return;
  }

  // Firestore documents have a size limit. Keep attachments small for this version.
  const totalFileBytes = selectedFiles.reduce((sum, file) => sum + file.size, 0);
  if (totalFileBytes > 450 * 1024) {
    $("fileError").textContent =
      "For now, select files with a combined size under 450 KB.";
    return;
  }

  const button = e.submitter || e.target.querySelector('button[type="submit"]');
  button.disabled = true;
  button.textContent = "Saving complaint…";

  try {
    if (!auth.currentUser) await signInAnonymously(auth);

    const attachments = await Promise.all(selectedFiles.map(fileToDataURL));
    const now = new Date();

    const complaint = {
      id: "CF-" + now.getTime().toString().slice(-8),
      title: $("title").value.trim(),
      category: $("category").value,
      location: $("location").value.trim(),
      priority: $("priority").value,
      description: $("description").value.trim(),
      attachments,
      status: "Pending",
      createdAt: now.toISOString()
    };

    if (!complaint.title || !complaint.category ||
        !complaint.location || !complaint.description) {
      alert("Please fill in all required fields.");
      return;
    }

    await addDoc(complaintsCollection, {
      ...complaint,
      submittedBy: auth.currentUser.uid
    });

    complaints.unshift(complaint);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(complaints));
    } catch (storageError) {
      console.warn("Local copy could not be saved:", storageError);
    }

    render();
    e.target.reset();
    selectedFiles = [];
    renderSelectedFiles();
    $("fileError").textContent = "";
    $("title").focus();
    alert("Complaint saved successfully!");
  } catch (error) {
    console.error("Complaint save failed:", error);
    alert("Complaint save failed: " + (error.message || error) +
      ". Check Firebase Authentication and Firestore Rules.");
  } finally {
    button.disabled = false;
    button.textContent = "Submit Complaint →";
  }
});

$("search").addEventListener("input", render);
$("filter").addEventListener("change", render);

$("exportBtn").addEventListener("click", () => {
  if (!complaints.length) {
    alert("No complaints to export yet.");
    return;
  }
  const fields = ["id","title","category","location","priority","description","status","createdAt","attachmentNames"];
  const csvCell = value => '"' + String(value ?? "").replace(/"/g, '""') + '"';
  const csv = [fields.join(","), ...complaints.map(c => fields.map(f => {
    if (f === "attachmentNames")
      return csvCell((c.attachments || []).map(a => a.name).join("; "));
    return csvCell(c[f]);
  }).join(","))].join("\r\n");

  const blob = new Blob(["\ufeff" + csv], { type:"text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "campusfix-complaints.csv";
  a.click();
  URL.revokeObjectURL(url);
});

async function startCampusFix() {
  complaints = loadLocalComplaints();
  render();
  renderSelectedFiles();

  try {
    const user = await new Promise((resolve, reject) => {
      let unsubscribe = () => {};

      unsubscribe = onAuthStateChanged(auth, async currentUser => {
        unsubscribe();

        try {
          if (currentUser) {
            resolve(currentUser);
          } else {
            const result = await signInAnonymously(auth);
            resolve(result.user);
          }
        } catch (error) {
          reject(error);
        }
      });
    });

    onSnapshot(
      query(
        complaintsCollection,
        where("submittedBy", "==", user.uid)
      ),
      snapshot => {
        complaints = snapshot.docs.map(doc => ({
          ...doc.data(),
          _docId: doc.id
        }));

        complaints.sort(
          (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
        );

        try {
          localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(complaints)
          );
        } catch (error) {
          console.warn("Local storage update failed:", error);
        }

        render();
      },
      error => {
        console.error("Live complaint updates failed:", error);
      }
    );
  } catch (error) {
    console.error("Firebase connection failed:", error);
  }
}

startCampusFix();