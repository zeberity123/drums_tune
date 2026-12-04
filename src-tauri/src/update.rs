//! New versions of the app. They are releases of the GitHub repository: the page asks GitHub for
//! the latest one, and this decides whether it is newer than the copy that runs and which file of
//! it this phone wants. An update is not installed from here: the browser downloads the APK and
//! Android installs it, over the copy that is there when both are signed with the same key.

use serde::{Deserialize, Serialize};

pub const REPOSITORY: &str = "zeberity123/drums_tune";

/// Where the page asks for the latest release.
pub fn latest_url() -> String {
    format!("https://api.github.com/repos/{REPOSITORY}/releases/latest")
}

/// What GitHub says about a release, as far as it matters here.
#[derive(Deserialize, Debug)]
pub struct Release {
    tag_name: String,
    html_url: String,
    #[serde(default)]
    draft: bool,
    #[serde(default)]
    prerelease: bool,
    #[serde(default)]
    assets: Vec<Asset>,
}

#[derive(Deserialize, Debug)]
pub struct Asset {
    name: String,
    browser_download_url: String,
}

#[derive(Serialize, Debug, PartialEq)]
pub struct Update {
    pub version: String,
    /// The APK for this phone; on a desktop, the page of the release.
    pub url: String,
}

/// "v1.2.3" or "1.2.3" as numbers.
fn numbers(version: &str) -> Option<[u64; 3]> {
    let mut parts = version.trim().trim_start_matches('v').split('.');
    let numbers = [parts.next()?.parse().ok()?, parts.next()?.parse().ok()?, parts.next()?.parse().ok()?];
    parts.next().is_none().then_some(numbers)
}

/// Only what lies among the releases of the repository is opened.
pub fn allowed(url: &str) -> bool {
    url.strip_prefix("https://github.com/").and_then(|rest| rest.strip_prefix(REPOSITORY)).is_some_and(|rest| rest.starts_with("/releases/"))
        && url.len() < 500
        && url.chars().all(|c| c.is_ascii_graphic())
}

/// The update `release` is for a copy of version `current`, when it is one.
pub fn find(release: &Release, current: &str, mobile: bool, arm64: bool) -> Option<Update> {
    if release.draft || release.prerelease || numbers(&release.tag_name)? <= numbers(current)? { return None; }
    let version = release.tag_name.trim().trim_start_matches('v').to_string();
    let url = if mobile {
        // The file for this phone's processor, or the one that holds them all.
        let own = if arm64 { "arm64" } else { "armv7" };
        let apk = |mark: &str| release.assets.iter().find(|asset| asset.name.ends_with(".apk") && !asset.name.contains("debug") && asset.name.contains(mark));
        apk(own).or_else(|| apk("universal"))?.browser_download_url.clone()
    } else {
        release.html_url.clone()
    };
    allowed(&url).then_some(Update { version, url })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn release(tag: &str, files: &[&str]) -> Release {
        Release {
            tag_name: tag.into(),
            html_url: format!("https://github.com/{REPOSITORY}/releases/tag/{tag}"),
            draft: false,
            prerelease: false,
            assets: files.iter().map(|name| Asset { name: name.to_string(), browser_download_url: format!("https://github.com/{REPOSITORY}/releases/download/{tag}/{name}") }).collect(),
        }
    }

    #[test]
    fn a_newer_release_is_an_update() {
        let newer = release("v0.2.0", &["Drums-Tune-0.2.0-android-arm64.apk"]);
        let update = find(&newer, "0.1.9", true, true).unwrap();
        assert_eq!(update.version, "0.2.0");
        assert_eq!(update.url, format!("https://github.com/{REPOSITORY}/releases/download/v0.2.0/Drums-Tune-0.2.0-android-arm64.apk"));
        // Numbers, not letters: 0.10.0 comes after 0.9.0.
        assert!(find(&release("v0.10.0", &["a-arm64.apk"]), "0.9.0", true, true).is_some());
        assert!(find(&release("v1.0.0", &["a-arm64.apk"]), "0.99.99", true, true).is_some());
        // The same version and older ones are not.
        assert_eq!(find(&newer, "0.2.0", true, true), None);
        assert_eq!(find(&newer, "0.2.1", true, true), None);
        assert_eq!(find(&newer, "1.0.0", true, true), None);
    }

    #[test]
    fn the_phone_takes_the_file_made_for_it() {
        let both = release("v0.2.0", &["notes.txt", "Drums-Tune-0.2.0-android-arm64-debug.apk", "Drums-Tune-0.2.0-android-universal.apk", "Drums-Tune-0.2.0-android-arm64.apk"]);
        assert!(find(&both, "0.1.0", true, true).unwrap().url.ends_with("android-arm64.apk"));
        assert!(find(&both, "0.1.0", true, false).unwrap().url.ends_with("android-universal.apk"));
        // A release without a file for this phone is no update for it.
        assert_eq!(find(&release("v0.2.0", &["Drums-Tune-0.2.0-android-arm64.apk"]), "0.1.0", true, false), None);
        assert_eq!(find(&release("v0.2.0", &[]), "0.1.0", true, true), None);
        // A desktop is shown the page of the release.
        assert_eq!(find(&release("v0.2.0", &[]), "0.1.0", false, false).unwrap().url, format!("https://github.com/{REPOSITORY}/releases/tag/v0.2.0"));
    }

    #[test]
    fn what_is_not_a_release_is_left_alone() {
        assert_eq!(find(&release("nightly", &["a-arm64.apk"]), "0.1.0", true, true), None);
        assert_eq!(find(&release("v0.2", &["a-arm64.apk"]), "0.1.0", true, true), None);
        assert_eq!(find(&release("v0.2.0.1", &["a-arm64.apk"]), "0.1.0", true, true), None);
        let mut draft = release("v0.2.0", &["a-arm64.apk"]);
        draft.prerelease = true;
        assert_eq!(find(&draft, "0.1.0", true, true), None);
        // A file that lies somewhere else is not opened.
        let mut elsewhere = release("v0.2.0", &["a-arm64.apk"]);
        elsewhere.assets[0].browser_download_url = "https://example.com/a-arm64.apk".into();
        assert_eq!(find(&elsewhere, "0.1.0", true, true), None);
    }

    #[test]
    fn only_the_releases_of_the_repository_are_opened() {
        assert!(allowed(&format!("https://github.com/{REPOSITORY}/releases/download/v1.0.0/a.apk")));
        assert!(allowed(&format!("https://github.com/{REPOSITORY}/releases/tag/v1.0.0")));
        assert!(!allowed(&format!("https://github.com/{REPOSITORY}-other/releases/tag/v1.0.0")));
        assert!(!allowed(&format!("https://github.com/{REPOSITORY}/issues")));
        assert!(!allowed(&format!("http://github.com/{REPOSITORY}/releases/tag/v1.0.0")));
        assert!(!allowed(&format!("https://github.com/{REPOSITORY}/releases/tag/v1.0.0 --flag")));
        assert!(!allowed("https://github.com/someone/else/releases/download/v1.0.0/a.apk"));
        assert!(!allowed("file:///sdcard/a.apk"));
    }

    #[test]
    fn reads_what_github_sends() {
        let text = r#"{"url":"https://api.github.com/x","tag_name":"v0.3.0","html_url":"https://github.com/zeberity123/drums_tune/releases/tag/v0.3.0","draft":false,"prerelease":false,"author":{"login":"x"},
            "assets":[{"id":1,"name":"Drums-Tune-0.3.0-android-arm64.apk","size":8000000,"browser_download_url":"https://github.com/zeberity123/drums_tune/releases/download/v0.3.0/Drums-Tune-0.3.0-android-arm64.apk"}],"body":"notes"}"#;
        let release: Release = serde_json::from_str(text).unwrap();
        assert_eq!(find(&release, "0.2.5", true, true).unwrap().version, "0.3.0");
    }
}
