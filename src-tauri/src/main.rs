// Prevents additional console window on Windows in release
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

use serde::Serialize;
use std::process::Command;
use std::thread;
use std::time::Duration;
use tauri::image::Image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{Emitter, Manager};

const GITHUB_REPO_URL: &str = "https://github.com/STDwang/Micro-landscape";

fn open_url_in_browser(url: &str) {
    if !url.starts_with("https://") {
        return;
    }
    #[cfg(target_os = "windows")]
    {
        let _ = Command::new("explorer").arg(url).spawn();
    }
    #[cfg(target_os = "macos")]
    {
        let _ = Command::new("open").arg(url).spawn();
    }
    #[cfg(target_os = "linux")]
    {
        let _ = Command::new("xdg-open").arg(url).spawn();
    }
}

#[tauri::command]
fn open_external_url(url: String) {
    // 仅允许打开 https 链接，防止任意命令注入
    open_url_in_browser(&url);
}

#[cfg(target_os = "windows")]
extern "system" {
    fn GetAsyncKeyState(vKey: i32) -> i16;
}

#[derive(Clone, Serialize)]
struct GlobalInputEvent {
    kind: &'static str,
    intensity: f32,
    label: String,
}

#[cfg(target_os = "windows")]
fn vk_to_display_label(vk: i32) -> String {
    match vk {
        0x01 => "Click".to_string(),
        0x08 => "⌫".to_string(),
        0x0D => "↵".to_string(),
        0x20 => "Space".to_string(),
        0x30..=0x39 => ((vk as u8) as char).to_string(),
        0x41..=0x5A => ((vk as u8) as char).to_string(),
        _ => "✦".to_string(),
    }
}

/// 轻量全局输入脉冲监听：仅实时转发按键视觉符用于屏幕 0.9 秒荧光落字动效，绝不落盘或记录任何日志
#[cfg(target_os = "windows")]
fn spawn_global_input_pulse_thread(app: tauri::AppHandle) {
    thread::spawn(move || {
        let mut prev_down = [false; 96];
        loop {
            let mut clicked = false;
            let mut entered = false;
            let mut spaced = false;
            let mut last_key_label: Option<String> = None;
            let mut other_hits: u32 = 0;

            for vk in [0x01i32, 0x08, 0x0D, 0x20]
                .into_iter()
                .chain(0x30..=0x39)
                .chain(0x41..=0x5A)
            {
                let idx = vk as usize;
                let state = unsafe { GetAsyncKeyState(vk) };
                let is_down = (state as u16 & 0x8000) != 0;
                if is_down && !prev_down[idx] {
                    match vk {
                        0x01 => clicked = true,
                        0x0D => entered = true,
                        0x20 => spaced = true,
                        _ => {
                            other_hits += 1;
                            last_key_label = Some(vk_to_display_label(vk));
                        }
                    }
                }
                prev_down[idx] = is_down;
            }

            if clicked {
                let _ = app.emit(
                    "global-input-pulse",
                    GlobalInputEvent {
                        kind: "click",
                        intensity: 0.85,
                        label: "✦ Click".to_string(),
                    },
                );
            } else if entered {
                let _ = app.emit(
                    "global-input-pulse",
                    GlobalInputEvent {
                        kind: "enter",
                        intensity: 1.05,
                        label: "↵ Enter".to_string(),
                    },
                );
            } else if spaced {
                let _ = app.emit(
                    "global-input-pulse",
                    GlobalInputEvent {
                        kind: "space",
                        intensity: 0.72,
                        label: "Space".to_string(),
                    },
                );
            } else if other_hits > 0 {
                let intensity = (0.48 + (other_hits.min(3) as f32) * 0.12).min(0.85);
                let _ = app.emit(
                    "global-input-pulse",
                    GlobalInputEvent {
                        kind: "key",
                        intensity,
                        label: last_key_label.unwrap_or_else(|| "✦".to_string()),
                    },
                );
            }

            thread::sleep(Duration::from_millis(60));
        }
    });
}

fn main() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![open_external_url])
        .setup(|app| {
            // 显式加载最新 3D 生态缸图标并同步到主窗口与右下角系统托盘
            let app_icon = Image::from_bytes(include_bytes!("../icons/icon.png"))
                .expect("failed to decode embedded app icon");

            if let Some(win) = app.get_webview_window("main") {
                let _ = win.set_icon(app_icon.clone());
            }

            let toggle_item =
                MenuItem::with_id(app, "toggle", "显示 / 隐藏生态缸", true, None::<&str>)?;
            let center_item =
                MenuItem::with_id(app, "center", "居中重置位置", true, None::<&str>)?;
            let sep1 = PredefinedMenuItem::separator(app)?;
            let star_item = MenuItem::with_id(
                app,
                "star",
                "⭐ 去 GitHub 点个 Star",
                true,
                None::<&str>,
            )?;
            let sep2 = PredefinedMenuItem::separator(app)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出生态缸", true, None::<&str>)?;

            let tray_menu = Menu::with_items(
                app,
                &[
                    &toggle_item,
                    &center_item,
                    &sep1,
                    &star_item,
                    &sep2,
                    &quit_item,
                ],
            )?;

            TrayIconBuilder::with_id("main-tray")
                .icon(app_icon)
                .tooltip("古法水缸生态盆景 · MicroLandscape")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .on_menu_event(|app, event| match event.id().as_ref() {
                    "toggle" => {
                        if let Some(win) = app.get_webview_window("main") {
                            if win.is_visible().unwrap_or(true) {
                                let _ = win.hide();
                            } else {
                                let _ = win.show();
                                let _ = win.set_focus();
                            }
                        }
                    }
                    "center" => {
                        if let Some(win) = app.get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.center();
                            let _ = win.set_focus();
                        }
                    }
                    "star" => {
                        open_url_in_browser(GITHUB_REPO_URL);
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        button_state: MouseButtonState::Up,
                        ..
                    } = event
                    {
                        if let Some(win) = tray.app_handle().get_webview_window("main") {
                            let _ = win.show();
                            let _ = win.set_focus();
                        }
                    }
                })
                .build(app)?;

            #[cfg(target_os = "windows")]
            spawn_global_input_pulse_thread(app.handle().clone());
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running MicroLandscape desktop app");
}
