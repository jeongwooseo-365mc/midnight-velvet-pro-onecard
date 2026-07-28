#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    tauri::Builder::default()
        .run(tauri::generate_context!())
        .expect("미드나이트 벨벳 프로 원카드를 실행하지 못했습니다.");
}
