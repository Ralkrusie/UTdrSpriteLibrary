package org.utdr.sprites;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.UUID;
import java.util.concurrent.TimeUnit;

/** Run with assertions enabled. Uses independent fixtures under releases/. */
public final class ShareCacheTest {
    static File fixture(File root, boolean shared) throws Exception {
        File dir = Files.createDirectory(root.toPath().resolve(UUID.randomUUID().toString())).toFile();
        File copy = Files.createFile(dir.toPath().resolve("sprite.png")).toFile();
        if (shared) ShareCache.mark(copy);
        return copy;
    }

    public static void main(String[] args) throws Exception {
        File root = Files.createTempDirectory(Paths.get("releases"), "share-cache-").toFile();
        File old = fixture(root, true), fresh = fixture(root, true), open = fixture(root, true);
        File unmarked = fixture(root, false), other = fixture(root, true);
        Files.createFile(other.getParentFile().toPath().resolve("other-file"));
        ShareCache.acquire(open);
        ShareCache.acquire(open);
        ShareCache.release(open);
        long now = System.currentTimeMillis();
        ShareCache.prune(root, now);
        assert old.exists() && fresh.exists();
        long later = now + TimeUnit.DAYS.toMillis(8);
        if (!fresh.setLastModified(later)) throw new IllegalStateException();
        ShareCache.prune(root, later);
        assert !old.getParentFile().exists() && fresh.exists() && open.exists();
        assert unmarked.exists() && other.exists();
        ShareCache.release(open);
        ShareCache.prune(root, later);
        assert !open.exists() && fresh.exists();
        System.out.println("PASS Android private share expiry, active readers and unmarked files: " + root);
    }
}
