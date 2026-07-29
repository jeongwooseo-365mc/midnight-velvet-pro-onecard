#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("미드나이트 벨벳 프로 원카드를 실행하지 못했습니다.");
}
