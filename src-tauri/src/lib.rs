mod db;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let database = db::open(app.handle()).map_err(|message| {
                std::io::Error::new(std::io::ErrorKind::Other, message)
            })?;
            app.manage(database);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![db::grade_db_batch, db::grade_db_query])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
