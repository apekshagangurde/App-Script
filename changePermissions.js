// ========== CONFIGURATION ==========
var FOLDER_IDS = [
  "1wIaWcdZlc11BjYsqd0XRgq-zfnK58112",
  // "ADD_MORE_FOLDER_IDS_HERE",
];

var DRY_RUN = true; // true = log only, false = actually change permissions

// ========== MAIN ==========
// PREREQUISITE: Enable "Drive API" (v3) under Services in Apps Script editor
function enforcePublicPermissions() {
  var start = Date.now();
  var changed = [];
  var errors = [];
  var token = ScriptApp.getOAuthToken();

  // Step 1: Ensure target folders are "Anyone with the link: Viewer"
  Logger.log("Checking " + FOLDER_IDS.length + " target folder(s)...");
  for (var i = 0; i < FOLDER_IDS.length; i++) {
    try {
      var meta = Drive.Files.get(FOLDER_IDS[i], { fields: "name", supportsAllDrives: true });
      var permsList = Drive.Permissions.list(FOLDER_IDS[i], { supportsAllDrives: true });

      var anyonePerm = null;
      var perms = permsList.permissions || [];
      for (var j = 0; j < perms.length; j++) {
        if (perms[j].type === "anyone") {
          anyonePerm = perms[j];
          break;
        }
      }

      if (!anyonePerm) {
        if (!DRY_RUN) {
          Drive.Permissions.create({ type: "anyone", role: "reader" }, FOLDER_IDS[i], { supportsAllDrives: true });
        }
        changed.push({ name: meta.name, issue: "target folder — set to anyone with link: viewer" });
        Logger.log((DRY_RUN ? "[DRY RUN] " : "[FIXED] ") + meta.name + ": set to public");
      } else if (anyonePerm.role !== "reader") {
        if (!DRY_RUN) {
          Drive.Permissions.update({ role: "reader" }, FOLDER_IDS[i], anyonePerm.id, { supportsAllDrives: true });
        }
        changed.push({ name: meta.name, issue: "target folder — changed from " + anyonePerm.role + " to viewer" });
        Logger.log((DRY_RUN ? "[DRY RUN] " : "[FIXED] ") + meta.name + ": " + anyonePerm.role + " → viewer");
      } else {
        Logger.log("OK: " + meta.name);
      }
    } catch (err) {
      errors.push("Root folder " + FOLDER_IDS[i] + ": " + err);
      Logger.log("[ERROR] " + err);
    }
  }

  // Step 2: Bulk fetch ALL folders (paginated, 1000/page), then filter to descendants in memory
  Logger.log("Fetching all folders...");
  var allFolders = [];
  var pageToken = null;
  do {
    var params = {
      q: "mimeType = 'application/vnd.google-apps.folder' and trashed = false",
      fields: "nextPageToken, files(id, name, parents, inheritedPermissionsDisabled, permissions(id, type, role))",
      pageSize: 1000,
      corpora: "allDrives",
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
      includePermissionsForView: "published"
    };
    if (pageToken) params.pageToken = pageToken;
    var result = Drive.Files.list(params);
    allFolders = allFolders.concat(result.files || []);
    pageToken = result.nextPageToken || null;
  } while (pageToken);

  Logger.log("Fetched " + allFolders.length + " total folders from your Google Drive in " + ((Date.now() - start) / 1000).toFixed(1) + "s");

  // Step 3: Filter to subfolders of target FOLDER_IDS (in memory)
  var parentMap = {};
  for (var i = 0; i < allFolders.length; i++) {
    if (allFolders[i].parents && allFolders[i].parents.length > 0) {
      parentMap[allFolders[i].id] = allFolders[i].parents[0];
    }
  }

  var rootSet = {};
  for (var i = 0; i < FOLDER_IDS.length; i++) {
    rootSet[FOLDER_IDS[i]] = true;
  }

  var cache = {};
  function isDescendant(startId) {
    if (cache[startId] !== undefined) return cache[startId];
    var path = [];
    var id = startId;
    var visited = {};
    while (id) {
      if (cache[id] !== undefined) {
        var result = cache[id];
        for (var p = 0; p < path.length; p++) cache[path[p]] = result;
        return result;
      }
      if (rootSet[id]) {
        for (var p = 0; p < path.length; p++) cache[path[p]] = true;
        return (cache[id] = true);
      }
      if (visited[id] || !parentMap[id]) {
        for (var p = 0; p < path.length; p++) cache[path[p]] = false;
        return false;
      }
      visited[id] = true;
      path.push(id);
      id = parentMap[id];
    }
    for (var p = 0; p < path.length; p++) cache[path[p]] = false;
    return false;
  }

  var limitedFolders = [];
  var wrongRoleFolders = [];
  var scannedCount = 0;

  for (var i = 0; i < allFolders.length; i++) {
    var f = allFolders[i];
    if (!isDescendant(f.id) || rootSet[f.id]) continue;
    scannedCount++;

    if (f.inheritedPermissionsDisabled === true) {
      limitedFolders.push(f);
    }

    var fPerms = f.permissions || [];
    for (var k = 0; k < fPerms.length; k++) {
      if (fPerms[k].type === "anyone" && fPerms[k].role !== "reader") {
        wrongRoleFolders.push({ id: f.id, name: f.name, permId: fPerms[k].id, role: fPerms[k].role });
        break;
      }
    }
  }

  Logger.log("Found " + scannedCount + " subfolders inside your FOLDER_IDS, skipped " + (allFolders.length - scannedCount - FOLDER_IDS.length) + " (not inside your target folders)");
  Logger.log("Issues: " + limitedFolders.length + " limited access, " + wrongRoleFolders.length + " wrong role");
  if (limitedFolders.length > 0) {
    Logger.log("Limited access folders:");
    for (var i = 0; i < limitedFolders.length; i++) {
      Logger.log("  - " + limitedFolders[i].name + " (" + limitedFolders[i].id + ")");
    }
  }
  if (wrongRoleFolders.length > 0) {
    Logger.log("Wrong role folders:");
    for (var i = 0; i < wrongRoleFolders.length; i++) {
      Logger.log("  - " + wrongRoleFolders[i].name + " — anyone is " + wrongRoleFolders[i].role + " (" + wrongRoleFolders[i].id + ")");
    }
  }

  // Step 4: Remove limited access in parallel
  if (limitedFolders.length > 0) {
    for (var i = 0; i < limitedFolders.length; i++) {
      changed.push({ name: limitedFolders[i].name, issue: "had limited access — removed" });
      Logger.log((DRY_RUN ? "[DRY RUN] " : "[FIX] ") + limitedFolders[i].name + ": limited access");
    }

    if (!DRY_RUN) {
      parallelFix(limitedFolders.map(function (f) {
        return {
          url: "https://www.googleapis.com/drive/v3/files/" + f.id + "?supportsAllDrives=true",
          method: "patch",
          contentType: "application/json",
          payload: JSON.stringify({ inheritedPermissionsDisabled: false }),
          headers: { Authorization: "Bearer " + token },
          muteHttpExceptions: true
        };
      }), limitedFolders, errors);
    }
  }

  // Step 5: Fix folders with wrong "anyone" role (commenter/writer → reader)
  if (wrongRoleFolders.length > 0) {
    for (var i = 0; i < wrongRoleFolders.length; i++) {
      changed.push({ name: wrongRoleFolders[i].name, issue: "anyone was " + wrongRoleFolders[i].role + " — changed to viewer" });
      Logger.log((DRY_RUN ? "[DRY RUN] " : "[FIX] ") + wrongRoleFolders[i].name + ": " + wrongRoleFolders[i].role + " → viewer");
    }

    if (!DRY_RUN) {
      parallelFix(wrongRoleFolders.map(function (f) {
        return {
          url: "https://www.googleapis.com/drive/v3/files/" + f.id + "/permissions/" + f.permId + "?supportsAllDrives=true",
          method: "patch",
          contentType: "application/json",
          payload: JSON.stringify({ role: "reader" }),
          headers: { Authorization: "Bearer " + token },
          muteHttpExceptions: true
        };
      }), wrongRoleFolders, errors);
    }
  }

  var elapsed = ((Date.now() - start) / 1000).toFixed(1);
  Logger.log("Done in " + elapsed + "s. " + changed.length + " changes, " + errors.length + " errors.");

  if (changed.length === 0 && errors.length === 0) {
    Logger.log("All folders are public. No action needed.");
    return;
  }

  sendReport(changed, errors);
}

// ========== PARALLEL FIX WITH RETRY ==========
function parallelFix(requests, items, errors) {
  var retries = 0;
  for (var b = 0; b < requests.length; b += 30) {
    var batch = requests.slice(b, b + 30);
    var responses = UrlFetchApp.fetchAll(batch);
    var rateLimited = false;
    for (var i = 0; i < responses.length; i++) {
      var code = responses[i].getResponseCode();
      if (code === 429 || (code === 403 && responses[i].getContentText().indexOf("rateLimitExceeded") > -1)) {
        rateLimited = true;
      } else if (code >= 400) {
        var errText = responses[i].getContentText();
        var itemName = (items[b + i] && items[b + i].name) || "unknown";
        errors.push(itemName + ": " + errText.substring(0, 200));
        Logger.log("[ERROR] " + itemName + ": " + errText.substring(0, 200));
      }
    }
    if (rateLimited && retries < 5) {
      retries++;
      Logger.log("Rate limited, waiting " + (retries * 5) + "s (retry " + retries + "/5)...");
      Utilities.sleep(retries * 5000);
      b -= 30; // retry same batch
    } else {
      if (rateLimited) {
        errors.push("Batch at index " + b + ": rate limit retries exhausted, batch skipped");
        Logger.log("[ERROR] Rate limit retries exhausted for batch at index " + b);
      }
      retries = 0;
      if (b + 30 < requests.length) Utilities.sleep(500);
    }
  }
}

// ========== SEND EMAIL REPORT ==========
function sendReport(changed, errors) {
  var email = Session.getActiveUser().getEmail();
  var mode = DRY_RUN ? "[DRY RUN] " : "";
  var subject = mode + "Drive Permissions: " + changed.length + " folders " + (DRY_RUN ? "need fix" : "fixed");
  var body = "";

  if (changed.length > 0) {
    body += (DRY_RUN ? "FOLDERS NEEDING FIX:\n" : "FOLDERS FIXED:\n");
    changed.forEach(function (c) {
      body += "  " + c.name + " — " + c.issue + "\n";
    });
    body += "\n";
  }

  if (errors.length > 0) {
    body += "ERRORS:\n";
    errors.forEach(function (item) {
      body += "  " + item + "\n";
    });
  }

  GmailApp.sendEmail(email, subject, body);
  Logger.log("Notification sent to " + email);
}
