package org.utdr.sprites;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/** Only marked copies prepared for sharing are eligible. Saved documents live elsewhere. */
final class ShareCache {
    private static final long RETENTION = TimeUnit.DAYS.toMillis(7);
    private static final Map<File, Integer> readers = new HashMap<>();
    private static final String MARKER = ".shared";

    private ShareCache() {}

    static void mark(File file) throws IOException {
        new File(file.getParentFile(), MARKER).createNewFile();
    }

    static synchronized void acquire(File file) {
        readers.put(file, readers.getOrDefault(file, 0) + 1);
        file.setLastModified(System.currentTimeMillis());
    }

    static synchronized void release(File file) {
        int remaining = readers.get(file) - 1;
        if (remaining > 0) readers.put(file, remaining);
        else readers.remove(file);
        file.setLastModified(System.currentTimeMillis());
    }

    static void prune(File exports, long now) {
        File[] folders = exports.listFiles();
        if (folders == null) return;
        for (File folder : folders) {
            try {
                String id = folder.getName();
                if (!UUID.fromString(id).toString().equals(id) || Files.isSymbolicLink(folder.toPath())) continue;
                File marker = new File(folder, MARKER);
                if (!marker.isFile() || !expired(marker, now)) continue;
                File[] entries = folder.listFiles();
                if (entries == null || entries.length != 2) continue;
                File copy = entries[0].equals(marker) ? entries[1] : entries[0];
                if (!copy.isFile() || Files.isSymbolicLink(copy.toPath())) continue;
                synchronized (ShareCache.class) {
                    if (readers.containsKey(copy) || !expired(copy, now)) continue;
                    if (copy.delete() && marker.delete()) folder.delete();
                }
            } catch (IllegalArgumentException ignored) {
                // Ignore unrelated directories.
            }
        }
    }

    private static boolean expired(File file, long now) {
        long modified = file.lastModified();
        return modified > 0 && modified < now - RETENTION;
    }
}
