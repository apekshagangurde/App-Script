function changePermissionsRecursive() {

  var DRY_RUN = true; // true = test mode (no changes), false = real changes
  var notifyEmail = Session.getActiveUser().getEmail(); // will send email to script owner

  Logger.log("========== SCRIPT STARTED ==========");


  var stats = {
    foldersUpdated: 0,
    filesUpdated: 0,
    foldersNeedsChange: 0,
    filesNeedsChange: 0,
    foldersSkipped: 0,
    filesSkipped: 0,
    foldersToUpdate: [],  
    filesToUpdate: [],     
    errors: []
  };

  try {
    var folderId = "1wIaWcdZlc11BjYsqd0XRgq-zfnK58112";
    var folder = DriveApp.getFolderById(folderId);

    processFolder(folder, stats, DRY_RUN);

  } catch (e) {
    stats.errors.push("Main script error: " + e);
    Logger.log("Main script error: " + e);
  }

  Logger.log("========== SCRIPT FINISHED ==========");
  Logger.log("Folders updated: " + stats.foldersUpdated);
  Logger.log("Files updated: " + stats.filesUpdated);

  Logger.log("Folders needing change: " + stats.foldersNeedsChange);
  Logger.log("Files needing change: " + stats.filesNeedsChange);

  Logger.log("Folders already correct: " + stats.foldersSkipped);
  Logger.log("Files already correct: " + stats.filesSkipped);

  // Print names of folders/files that need update
  if (stats.foldersToUpdate.length > 0) {
    Logger.log("Folders that need update:");
    stats.foldersToUpdate.forEach((name) => Logger.log(" - " + name));
  }

  if (stats.filesToUpdate.length > 0) {
    Logger.log("Files that need update:");
    stats.filesToUpdate.forEach((name) => Logger.log(" - " + name));
  }

  // Send email if any errors occurred
  if (stats.errors.length > 0) {
    var subject = "Google Drive Permission Script: Errors Found";
    var body = "The following errors occurred during execution:\n\n" + stats.errors.join("\n");
    GmailApp.sendEmail(notifyEmail, subject, body);
    Logger.log("Errors detected. Notification sent to " + notifyEmail);
  }
}

function processFolder(folder, stats, DRY_RUN) {

  Logger.log("Checking folder: " + folder.getName());

  // Process folder permissions
  try {
    var access = folder.getSharingAccess();
    var permission = folder.getSharingPermission();

    var needsChange =
      access !== DriveApp.Access.ANYONE_WITH_LINK ||
      permission !== DriveApp.Permission.VIEW;

    if (needsChange) {
      stats.foldersNeedsChange++;
      stats.foldersToUpdate.push(folder.getName()); // store name

      if (!DRY_RUN) {
        folder.setSharing(
          DriveApp.Access.ANYONE_WITH_LINK,
          DriveApp.Permission.VIEW
        );
        stats.foldersUpdated++;
        Logger.log("Folder permission updated: " + folder.getName());
      } else {
        Logger.log("DRY RUN: Folder would be updated -> " + folder.getName());
      }

    } else {
      stats.foldersSkipped++;
    }

  } catch (e) {
    Logger.log("Folder error: " + e);
    stats.errors.push("Folder error (" + folder.getName() + "): " + e);
  }

  // Process files in folder
  var files = folder.getFiles();
  while (files.hasNext()) {
    var file = files.next();

    try {
      var access = file.getSharingAccess();
      var permission = file.getSharingPermission();

      var needsChange =
        access !== DriveApp.Access.ANYONE_WITH_LINK ||
        permission !== DriveApp.Permission.VIEW;

      if (needsChange) {
        stats.filesNeedsChange++;
        stats.filesToUpdate.push(file.getName()); // store name

        if (!DRY_RUN) {
          file.setSharing(
            DriveApp.Access.ANYONE_WITH_LINK,
            DriveApp.Permission.VIEW
          );
          stats.filesUpdated++;
          Logger.log("File permission updated: " + file.getName());
        } else {
          Logger.log("DRY RUN: File would be updated -> " + file.getName());
        }

      } else {
        stats.filesSkipped++;
      }

    } catch (e) {
      Logger.log("File error: " + e);
      stats.errors.push("File error (" + file.getName() + "): " + e);
    }
  }

  // Process subfolders recursively
  var folders = folder.getFolders();
  while (folders.hasNext()) {
    processFolder(folders.next(), stats, DRY_RUN);
  }
}