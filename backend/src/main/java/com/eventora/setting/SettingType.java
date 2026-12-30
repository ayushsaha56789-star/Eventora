package com.eventora.setting;

/** How a setting's value is written and checked. Values are always stored as text. */
public enum SettingType {
    /** {@code true} or {@code false}. */
    BOOLEAN,
    /** A whole number between the setting's min and max. */
    NUMBER,
    /** Free text up to the setting's max length. */
    TEXT
}
