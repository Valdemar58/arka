import { expect, it } from "vitest";
import { videoEmbed, youtubeError } from "./video-embed";
it("identifies the app origin and avoids redirect/fullscreen permission changes", () => {
 const r=videoEmbed("https://youtube.com/embed/test?start=12#part","https://cinema.test/anime/1?secret=x"); const u=new URL(r.src);
 expect(r.youtube).toBe(true);expect(u.hostname).toBe("www.youtube.com");expect(u.searchParams.get("origin")).toBe("https://cinema.test");expect(u.searchParams.get("start")).toBe("12");expect(u.searchParams.get("enablejsapi")).toBe("1");expect(u.searchParams.get("fs")).toBe("0");expect(u.searchParams.get("autoplay")).toBe("1");expect(u.hash).toBe("#part");
});
it("handles nocookie and leaves other providers outside the YouTube API",()=>{
 expect(videoEmbed("https://www.youtube-nocookie.com/embed/a","https://cinema.test").youtube).toBe(true);
 const other=videoEmbed("https://vk.com/video_ext.php?oid=123","https://cinema.test");expect(other.youtube).toBe(false);expect(other.src).toContain("oid=123");expect(other.src).not.toContain("enablejsapi");
});
it("rejects unsafe frame URLs and never treats lookalike domains as YouTube",()=>{
 for(const url of ["javascript:alert(1)","http://www.youtube.com/embed/a","https://user:pass@www.youtube.com/embed/a"])expect(()=>videoEmbed(url,"https://cinema.test")).toThrow();
 expect(videoEmbed("https://www.youtube.com.evil.test/embed/a","https://cinema.test").youtube).toBe(false);
});
it("distinguishes embed restrictions, identification and unavailable content",()=>{
 expect(youtubeError(153)).toContain("идентификацию");expect(youtubeError(150)).toContain("запретил");expect(youtubeError(100)).toContain("удалён");expect(youtubeError(999)).toContain("999");
});
