using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Threading;
using PsExporter.Models;
using PsExporter.Services;
using PsExporter.ViewModels;

namespace PsExporter.Views;

public partial class MainWindow
{
    private Key? _exportShortcutHeldKey;
    private bool IsCapturingExportShortcut => DataContext is MainViewModel { IsExportShortcutCapturing: true };

    private void OnExportShortcutClick(object? sender, RoutedEventArgs e)
    {
        if (DataContext is not MainViewModel model) return;
        if (IsCapturingExportShortcut)
        {
            StopExportShortcutCapture();
            return;
        }
        StopSummonHotkeyCapture();
        model.IsExportShortcutCapturing = true;
        if (sender is Button button) button.Focus();
    }

    private void OnExportShortcutLostFocus(object? sender, RoutedEventArgs e) => StopExportShortcutCapture();

    private void StopExportShortcutCapture()
    {
        if (DataContext is not MainViewModel model || !IsCapturingExportShortcut) return;
        model.IsExportShortcutCapturing = false;
    }

    private void OnExportShortcutCaptureKeyDown(object? sender, KeyEventArgs args)
    {
        if (!IsCapturingExportShortcut || DataContext is not MainViewModel model) return;
        args.Handled = true;
        if (ExportShortcut.IsModifierKey(args.Key)) return;

        if (args.Key == Key.Escape)
        {
            StopExportShortcutCapture();
            return;
        }
        if (args.Key == Key.Back && args.KeyModifiers == KeyModifiers.None)
        {
            if (model.ExportShortcut.Length > 0) model.ExportShortcut = "";
            ReportExportShortcutStatus(model, "导出快捷键已清空（仍可使用回车键导出）");
            StopExportShortcutCapture();
            return;
        }
        if (args.Key is Key.Enter or Key.Return && args.KeyModifiers == KeyModifiers.None)
        {
            ReportExportShortcutStatus(model, "回车键已固定用于导出，请按下其他单键、双键或三键快捷键");
            return;
        }
        if (ExportShortcut.TryFormat(args.Key, args.KeyModifiers, out var text))
        {
            model.ExportShortcut = text;
            ReportExportShortcutStatus(model, $"导出快捷键已设为 {text}（与回车键共存）");
            StopExportShortcutCapture();
            return;
        }
        if ((args.KeyModifiers & KeyModifiers.Meta) != 0)
        {
            ReportExportShortcutStatus(model, "导出快捷键请使用单键或 Ctrl / Alt / Shift 组合，不支持 Win 键");
            return;
        }
        if (ExportShortcut.CountModifiers(args.KeyModifiers) > ExportShortcut.MaxModifiers)
        {
            ReportExportShortcutStatus(model, "导出快捷键最多支持三键（最多搭配 2 个修饰键）");
            return;
        }
        ReportExportShortcutStatus(model, "不支持此按键，请尝试字母、数字、空格、方向键、符号键或 F1–F12");
    }

    private void ClearExportShortcutHeldKey(Key key)
    {
        var normalized = key == Key.Return ? Key.Enter : key;
        if (_exportShortcutHeldKey == normalized) _exportShortcutHeldKey = null;
    }

    private void OnExportShortcutKeyDown(object? sender, KeyEventArgs args)
    {
        if (args.Handled || !IsActive
            || DataContext is not MainViewModel { IsViewSetting: false, IsPresetEditorOpen: false } model
            || FindFocusedEditor() is not null || IsPopupInputSource(args.Source)
            || _openLayerHelp?.IsOpen == true || ExportPresets.HasOpenMenu) return;

        var normalizedKey = args.Key == Key.Return ? Key.Enter : args.Key;
        var isEnter = normalizedKey == Key.Enter && args.KeyModifiers == KeyModifiers.None;
        var isCustomExport = ExportShortcut.Matches(model.ExportShortcut, normalizedKey, args.KeyModifiers);
        var mode = !isCustomExport && args.KeyModifiers == KeyModifiers.Shift ? args.Key switch
        {
            Key.D1 => ExportMode.QuickExport,
            Key.D2 => ExportMode.AllArtboards,
            Key.D3 => ExportMode.Layers,
            Key.D4 => ExportMode.Slices,
            _ => (ExportMode?)null
        } : null;

        if (!isEnter && !isCustomExport && mode is null) return;

        if (mode is { } selected)
        {
            args.Handled = true;
            if (model.CanChangeMode)
            {
                model.SelectModeCommand.Execute(selected);
                Focus();
            }
            return;
        }

        // Preserve Enter/Space on controls reached by keyboard navigation.
        if ((isEnter || (normalizedKey == Key.Space && args.KeyModifiers == KeyModifiers.None))
            && args.Source is Button button && button != StartExportButton && button.Classes.Contains(":focus-visible"))
            return;

        args.Handled = true;
        if (_exportShortcutHeldKey == normalizedKey) return;
        _exportShortcutHeldKey = normalizedKey;
        if (model.StartExportCommand.CanExecute(null)) model.StartExportCommand.Execute(null);
    }

    private static void ReportExportShortcutStatus(MainViewModel model, string text)
        => Dispatcher.UIThread.Post(() => model.SettingsStatusText = text, DispatcherPriority.Loaded);
}
