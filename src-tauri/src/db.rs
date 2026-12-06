use std::sync::{Arc, Mutex};

use rusqlite::{params_from_iter, types::Value as SqlValue, Connection};
use serde_json::{Map, Value};
use tauri::{AppHandle, Manager};

pub struct GradeDb {
    conn: Arc<Mutex<Connection>>,
}

#[derive(serde::Deserialize)]
pub struct SqlStatement {
    sql: String,
    #[serde(default)]
    params: Vec<Value>,
}

pub fn open(app: &AppHandle) -> Result<GradeDb, String> {
    let dir = app.path().app_data_dir().map_err(|error| error.to_string())?;
    std::fs::create_dir_all(&dir).map_err(|error| error.to_string())?;
    let conn = Connection::open(dir.join("grade-sheet.db")).map_err(|error| error.to_string())?;
    conn.busy_timeout(std::time::Duration::from_secs(5)).map_err(|error| error.to_string())?;
    conn.pragma_update(None, "journal_mode", "WAL").map_err(|error| error.to_string())?;
    conn.pragma_update(None, "foreign_keys", "ON").map_err(|error| error.to_string())?;
    conn.pragma_update(None, "synchronous", "NORMAL").map_err(|error| error.to_string())?;
    Ok(GradeDb { conn: Arc::new(Mutex::new(conn)) })
}

fn to_sql(value: &Value) -> SqlValue {
    match value {
        Value::Null => SqlValue::Null,
        Value::Bool(flag) => SqlValue::Integer(if *flag { 1 } else { 0 }),
        Value::Number(number) => number
            .as_i64()
            .map(SqlValue::Integer)
            .or_else(|| number.as_f64().map(SqlValue::Real))
            .unwrap_or(SqlValue::Null),
        Value::String(text) => SqlValue::Text(text.clone()),
        other => SqlValue::Text(other.to_string()),
    }
}

fn from_sql(value: SqlValue) -> Value {
    match value {
        SqlValue::Null => Value::Null,
        SqlValue::Integer(number) => Value::from(number),
        SqlValue::Real(number) => serde_json::Number::from_f64(number).map(Value::Number).unwrap_or(Value::Null),
        SqlValue::Text(text) => Value::String(text),
        SqlValue::Blob(_) => Value::Null,
    }
}

fn batch(conn: &Arc<Mutex<Connection>>, statements: Vec<SqlStatement>) -> Result<(), String> {
    if statements.is_empty() {
        return Ok(());
    }
    let mut guard = conn.lock().map_err(|error| error.to_string())?;
    if statements.len() == 1 {
        let statement = &statements[0];
        let params: Vec<SqlValue> = statement.params.iter().map(to_sql).collect();
        guard.execute(&statement.sql, params_from_iter(params.iter())).map_err(|error| error.to_string())?;
        return Ok(());
    }
    let tx = guard.transaction().map_err(|error| error.to_string())?;
    for statement in &statements {
        let params: Vec<SqlValue> = statement.params.iter().map(to_sql).collect();
        tx.execute(&statement.sql, params_from_iter(params.iter())).map_err(|error| error.to_string())?;
    }
    tx.commit().map_err(|error| error.to_string())
}

fn query(conn: &Arc<Mutex<Connection>>, sql: String, params: Vec<Value>) -> Result<Vec<Map<String, Value>>, String> {
    let guard = conn.lock().map_err(|error| error.to_string())?;
    let owned: Vec<SqlValue> = params.iter().map(to_sql).collect();
    let mut statement = guard.prepare(&sql).map_err(|error| error.to_string())?;
    let columns: Vec<String> = statement.column_names().iter().map(|name| (*name).to_string()).collect();
    let mut rows = statement.query(params_from_iter(owned.iter())).map_err(|error| error.to_string())?;
    let mut result = Vec::new();
    loop {
        let Some(row) = rows.next().map_err(|error| error.to_string())? else { break };
        let mut record = Map::new();
        for (index, name) in columns.iter().enumerate() {
            let value = row.get::<_, SqlValue>(index).map_err(|error| error.to_string())?;
            record.insert(name.clone(), from_sql(value));
        }
        result.push(record);
    }
    Ok(result)
}

#[tauri::command]
pub async fn grade_db_batch(db: tauri::State<'_, GradeDb>, statements: Vec<SqlStatement>) -> Result<(), String> {
    let conn = db.conn.clone();
    tauri::async_runtime::spawn_blocking(move || batch(&conn, statements))
        .await
        .map_err(|error| error.to_string())?
}

#[tauri::command]
pub async fn grade_db_query(db: tauri::State<'_, GradeDb>, sql: String, params: Vec<Value>) -> Result<Vec<Map<String, Value>>, String> {
    let conn = db.conn.clone();
    tauri::async_runtime::spawn_blocking(move || query(&conn, sql, params))
        .await
        .map_err(|error| error.to_string())?
}
