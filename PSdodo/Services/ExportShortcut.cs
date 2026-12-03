using System.Text;
using Avalonia.Input;

namespace PsExporter.Services;

/// <summary>
/// 窗口内自定义导出快捷键（与回车键共存）的解析、格式化与匹配。
/// 支持单键（0 修饰键 + 主键）、双键（1 修饰键 + 主键）、三键（2 修饰键 + 主键）。
/// </summary>
public static class ExportShortcut
{
    public const int MaxModifiers = 2;

    public static bool IsModifierKey(Key key) => key is Key.LeftCtrl or Key.RightCtrl
        or Key.LeftAlt or Key.RightAlt
        or Key.LeftShift or Key.RightShift
        or Key.LWin or Key.RWin;

    public static int CountModifiers(KeyModifiers modifiers)
    {
        var count = 0;
        if ((modifiers & KeyModifiers.Control) != 0) count++;
        if ((modifiers & KeyModifiers.Alt) != 0) count++;
        if ((modifiers & KeyModifiers.Shift) != 0) count++;
        if ((modifiers & KeyModifiers.Meta) != 0) count++;
        return count;
    }

    /// <summary>
    /// 仅支持 Ctrl / Alt / Shift 作为修饰键，且最多 2 个修饰键（总计 1–3 键）。
    /// 裸回车（已固定用于导出）、Esc、Tab、裸退格以及纯修饰键不作为可配置主热键。
    /// </summary>
    public static bool Supports(Key key, KeyModifiers modifiers)
    {
        if (IsModifierKey(key) || !TryGetKeyName(key, out _)) return false;
        if ((modifiers & KeyModifiers.Meta) != 0) return false;
        if (CountModifiers(modifiers) > MaxModifiers) return false;
        if (modifiers == KeyModifiers.None && key is Key.Enter or Key.Return or Key.Back) return false;
        return true;
    }

    public static bool TryFormat(Key key, KeyModifiers modifiers, out string text)
    {
        text = string.Empty;
        if (!Supports(key, modifiers) || !TryGetKeyName(key, out var keyName)) return false;
        var builder = new StringBuilder(24);
        if ((modifiers & KeyModifiers.Control) != 0) builder.Append("Ctrl+");
        if ((modifiers & KeyModifiers.Alt) != 0) builder.Append("Alt+");
        if ((modifiers & KeyModifiers.Shift) != 0) builder.Append("Shift+");
        builder.Append(keyName);
        text = builder.ToString();
        return true;
    }

    public static bool TryParse(string? text, out Key key, out KeyModifiers modifiers)
    {
        key = Key.None;
        modifiers = KeyModifiers.None;
        if (string.IsNullOrWhiteSpace(text)) return false;

        foreach (var token in text.Split('+', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            switch (token.ToUpperInvariant())
            {
                case "CTRL" or "CONTROL": modifiers |= KeyModifiers.Control; continue;
                case "ALT": modifiers |= KeyModifiers.Alt; continue;
                case "SHIFT": modifiers |= KeyModifiers.Shift; continue;
                case "WIN" or "WINDOWS" or "META": modifiers |= KeyModifiers.Meta; continue;
            }
            if (key != Key.None || !TryParseKey(token, out key)) return false;
        }
        return Supports(key, modifiers);
    }

    /// <summary>空串表示未设置；无效配置回落为空串，不占用按键。</summary>
    public static string Normalize(string? text)
    {
        if (string.IsNullOrWhiteSpace(text)) return string.Empty;
        return TryParse(text, out var key, out var modifiers) && TryFormat(key, modifiers, out var canonical)
            ? canonical
            : string.Empty;
    }

    public static bool Matches(string? shortcutText, Key key, KeyModifiers modifiers)
    {
        if (string.IsNullOrWhiteSpace(shortcutText)) return false;
        if (!TryParse(shortcutText, out var expectedKey, out var expectedModifiers)) return false;
        var normalizedKey = key == Key.Return ? Key.Enter : key;
        var normalizedMods = modifiers & (KeyModifiers.Control | KeyModifiers.Alt | KeyModifiers.Shift | KeyModifiers.Meta);
        return normalizedKey == expectedKey && normalizedMods == expectedModifiers;
    }

    private static bool TryGetKeyName(Key key, out string name)
    {
        var normalized = key == Key.Return ? Key.Enter : key;
        name = normalized switch
        {
            >= Key.A and <= Key.Z => ((char)('A' + (normalized - Key.A))).ToString(),
            >= Key.D0 and <= Key.D9 => ((char)('0' + (normalized - Key.D0))).ToString(),
            >= Key.NumPad0 and <= Key.NumPad9 => "NumPad" + (normalized - Key.NumPad0),
            >= Key.F1 and <= Key.F12 => "F" + (1 + (normalized - Key.F1)),
            Key.Space => "Space",
            Key.Enter => "Enter",
            Key.Back => "Backspace",
            Key.Insert => "Insert",
            Key.Delete => "Delete",
            Key.Home => "Home",
            Key.End => "End",
            Key.PageUp => "PageUp",
            Key.PageDown => "PageDown",
            Key.Up => "Up",
            Key.Down => "Down",
            Key.Left => "Left",
            Key.Right => "Right",
            Key.OemTilde => "`",
            Key.OemMinus => "-",
            Key.OemPlus => "=",
            Key.OemOpenBrackets => "[",
            Key.OemCloseBrackets => "]",
            Key.OemPipe => "\\",
            Key.OemSemicolon => ";",
            Key.OemQuotes => "'",
            Key.OemComma => ",",
            Key.OemPeriod => ".",
            Key.OemQuestion => "/",
            _ => string.Empty
        };
        return name.Length > 0;
    }

    private static bool TryParseKey(string token, out Key key)
    {
        key = Key.None;
        var upper = token.ToUpperInvariant();
        if (upper.Length == 1 && upper[0] is >= 'A' and <= 'Z')
        {
            key = Key.A + (upper[0] - 'A');
            return true;
        }
        if (upper.Length == 1 && char.IsAsciiDigit(upper[0]))
        {
            key = Key.D0 + (upper[0] - '0');
            return true;
        }
        if (upper.StartsWith("NUMPAD", StringComparison.Ordinal)
            && upper.Length == 7 && char.IsAsciiDigit(upper[6]))
        {
            key = Key.NumPad0 + (upper[6] - '0');
            return true;
        }
        if (upper.StartsWith('F') && int.TryParse(upper[1..], out var fn) && fn is >= 1 and <= 12)
        {
            key = Key.F1 + (fn - 1);
            return true;
        }
        key = upper switch
        {
            "SPACE" => Key.Space,
            "ENTER" or "RETURN" => Key.Enter,
            "BACK" or "BACKSPACE" => Key.Back,
            "INSERT" or "INS" => Key.Insert,
            "DELETE" or "DEL" => Key.Delete,
            "HOME" => Key.Home,
            "END" => Key.End,
            "PAGEUP" or "PGUP" => Key.PageUp,
            "PAGEDOWN" or "PGDN" => Key.PageDown,
            "UP" => Key.Up,
            "DOWN" => Key.Down,
            "LEFT" => Key.Left,
            "RIGHT" => Key.Right,
            "`" or "~" => Key.OemTilde,
            "-" => Key.OemMinus,
            "=" => Key.OemPlus,
            "[" => Key.OemOpenBrackets,
            "]" => Key.OemCloseBrackets,
            "\\" => Key.OemPipe,
            ";" => Key.OemSemicolon,
            "'" => Key.OemQuotes,
            "," => Key.OemComma,
            "." => Key.OemPeriod,
            "/" => Key.OemQuestion,
            _ => Key.None
        };
        return key != Key.None;
    }
}
