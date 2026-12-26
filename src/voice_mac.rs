//! The Mac doesn't tell apps how loud another app is without asking to record it, so this is only on Windows.

use serde_json::Value;
use tao::event_loop::EventLoopProxy;

pub struct Voice;

impl Voice {
    pub fn listen(_: &EventLoopProxy<Value>) -> Self {
        Self
    }
}
