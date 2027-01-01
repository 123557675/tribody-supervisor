using System;
using System.IO;
using System.Linq;
using System.Text;
using System.Diagnostics;
using System.Threading;
using System.Windows.Automation;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Collections.Generic;
using System.Web.Script.Serialization;
using E=System.Windows.Automation.AutomationElement;
class GeminiWindow {
 static JavaScriptSerializer json=new JavaScriptSerializer();
 static void Emit(object value){Console.WriteLine(json.Serialize(value));Console.Out.Flush();}
 static void Check(bool ok,string msg){if(!ok)throw new Exception(msg);}
 static E win;
 static string edge;
 static IEnumerable<E> Windows(){
   var cond=new PropertyCondition(E.ClassNameProperty,"Chrome_WidgetWin_1");
   foreach(E w in E.RootElement.FindAll(TreeScope.Children,cond)){
     bool valid=false;
     try {valid=String.Equals(Process.GetProcessById(w.Current.ProcessId).MainModule.FileName,edge,StringComparison.OrdinalIgnoreCase);} catch{}
     if(valid)yield return w;
   }
 }
 static E[] All(E root, params ControlType[] types){
   Condition cond=Condition.TrueCondition;
   var props=types.Select(t=>(Condition)new PropertyCondition(E.ControlTypeProperty,t)).ToArray();
   if(props.Length>0)cond=props.Length==1?props[0]:new OrCondition(props);
   return root.FindAll(TreeScope.Descendants,cond).Cast<E>().ToArray();
 }
 static string Name(E el){try{return el.Current.Name??"";}catch(ElementNotAvailableException){return "";}}
 static string Value(E el){
   object p;
   if(el.TryGetCurrentPattern(ValuePattern.Pattern,out p))return ((ValuePattern)p).Current.Value;
   return "";
 }
 static E Doc(bool fresh){
   var docs=All(win,ControlType.Document).Where(x=>!x.Current.IsOffscreen && Regex.IsMatch(Value(x),fresh?@"^https://gemini\.google\.com/app/?$":@"^https://gemini\.google\.com/app(/[a-zA-Z0-9_-]+)?/?$")).ToArray();
   Check(docs.Length==1,"无法确认 Gemini 官网对话地址");
   return docs[0];
 }
 static void Open(){
   var before=Windows().Select(w=>w.Current.NativeWindowHandle).ToArray();
   Process.Start(new ProcessStartInfo(edge,"--new-window https://gemini.google.com/app"){UseShellExecute=false});
   string reason="未找到独立 Edge 窗口";
   for(int i=0;i<55;i++){
     Thread.Sleep(500);
     try{
       var targets=Windows().Where(w=>!before.Contains(w.Current.NativeWindowHandle)&&Name(w).Contains("Gemini")).ToArray();
       if(targets.Length!=1)continue;
       win=targets[0];
       E doc=Doc(true);
       if(All(doc,ControlType.Edit).Any(e=>Name(e).Contains("Gemini")))return;
       reason="未检测到提示框";
     }catch(Exception e){reason=e.Message;}
   }
   throw new Exception(reason);
 }
 static string Tier(E doc){
   var accounts=All(doc,ControlType.Hyperlink,ControlType.Button).Select(Name).Where(n=>Regex.IsMatch(n,"Google (账号|帐号|Account)",RegexOptions.IgnoreCase)).ToArray();
   Check(accounts.Length==1,"请在 Edge 登录 Gemini 并确认账号");
   var m=Regex.Match(accounts[0],@"\b(Plus|Pro|Ultra)\b\s*$",RegexOptions.IgnoreCase);
   return m.Success?m.Value.ToLowerInvariant():"unknown";
 }
 static string Model(E doc){
   var m=All(doc).Select(Name).FirstOrDefault(n=>n.Contains("当前模式")||n.Contains("current mode"))??"";
   return Regex.Match(m,@"Helium|Hydrogen|Flash|Thinking|Pro",RegexOptions.IgnoreCase).Value;
 }
 static E UsageDoc(){
   return All(win,ControlType.Document).Single(x=>Regex.IsMatch(Value(x),@"^https://gemini\.google\.com/usage/?$"));
 }
 static void Usage(){
   Open();
   try{
     Thread.Sleep(5000);
     var doc=Doc(true);
     var tier=Tier(doc);
     var settings=All(doc,ControlType.Button,ControlType.MenuItem).Single(x=>Name(x)=="设置"||Name(x)=="Settings");
     object pattern;
     if(settings.TryGetCurrentPattern(ExpandCollapsePattern.Pattern,out pattern))((ExpandCollapsePattern)pattern).Expand();
     else ((InvokePattern)settings.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
     Thread.Sleep(1200);
     var usage=All(Doc(true),ControlType.MenuItem).Single(x=>Name(x)=="用量限额"||Name(x)=="Usage limits");
     ((InvokePattern)usage.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
     for(int i=0;i<16;i++){
       Thread.Sleep(850);
       try{
         var rows=All(UsageDoc(),ControlType.ListItem).Select(Name).Where(x=>x.Contains("%")&&x.Length<120).Take(4).ToArray();
         if(rows.Length<2&&i<10)continue;
         Emit(new {rows=rows,tier=tier});
         return;
       }catch(InvalidOperationException){}catch(ElementNotAvailableException){}
     }
     throw new Exception("未读取到用量限额");
   }finally{try{UsageDoc();Close();}catch{}}
 }
 static void Main(string[] args){
   Console.InputEncoding=new UTF8Encoding(false);
   Console.OutputEncoding=new UTF8Encoding(false);
   try{
     edge=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),@"Microsoft\Edge\Application\msedge.exe");
     if(args.Contains("--usage")){Usage();return;}
     Open(); Thread.Sleep(5000);
     var doc=Doc(true);
     Emit(new {tier=Tier(doc),model=Model(doc)});
     if(!args.Contains("--probe"))Run();else Close();
   }catch(Exception e){Emit(new {error=e.GetType().Name+" "+e.Message});Environment.ExitCode=1;}
 }
 static void Close(){if(All(win,ControlType.TabItem).Length==1)((WindowPattern)win.GetCurrentPattern(WindowPattern.Pattern)).Close();}
 static E Editor(E doc){
    var fields=All(doc,ControlType.Edit).Where(x=>Name(x)=="为 Gemini 输入提示"||Name(x)=="Enter a prompt for Gemini").ToArray();
    Check(fields.Length==1,"找不到唯一输入框");
    return fields[0];
 }
 static string Normalize(string s){return Regex.Replace(s,@"[\s\u200b]","");}
 static E Fill(string prompt){
    var doc=Doc(true);
    var field=Editor(doc);
    var initial=Normalize(Value(field));
    var body=Normalize(((TextPattern)field.GetCurrentPattern(TextPattern.Pattern)).DocumentRange.GetText(-1));
    Check(initial==body && new[]{"","输入@可使用关联应用、skill等更多功能","问问Gemini","试试用^⇧D进行语音输入"}.Contains(initial),"输入框已有内容，未发送 "+initial.Length+"/"+body.Length);
    Check(All(doc,ControlType.Button).Any(b=>Name(b)=="对话"&&((TogglePattern)b.GetCurrentPattern(TogglePattern.Pattern)).Current.ToggleState==ToggleState.On),"需要普通对话模式");
    field.SetFocus();
    Thread.Sleep(250);
    Check(field.Current.HasKeyboardFocus,"输入框失去焦点");
    ((ValuePattern)field.GetCurrentPattern(ValuePattern.Pattern)).SetValue(prompt);
    Thread.Sleep(900);
    doc=Doc(true);
    Check(Normalize(Value(Editor(doc)))==Normalize(prompt),"网页文本回读不符，未提交");
    var buttons=All(doc,ControlType.Button).Where(b=>Name(b)=="发送"||Name(b)=="Send").ToArray();
    Check(buttons.Length==1&&buttons[0].Current.IsEnabled,"发送按钮不可用");
    return buttons[0];
 }
 static string ReadAnswer(string marker){
   E doc=Doc(false);
   if(!Value(doc).Contains("/app/"))return "";
   if(All(doc,ControlType.Button).Any(btn=>Name(btn)=="停止回答"||Name(btn)=="Stop response"))return "";
   string content=((TextPattern)doc.GetCurrentPattern(TextPattern.Pattern)).DocumentRange.GetText(-1);
   string first="BEGIN"+marker,last="END"+marker;
   int a=content.LastIndexOf(first,StringComparison.Ordinal),b=content.LastIndexOf(last,StringComparison.Ordinal);
   if(a<0||b<=a+first.Length)return "";
   string answer=content.Substring(a+first.Length,b-a-first.Length).Trim();
   if(answer.Contains("标记")&&answer.Contains("任务数据"))return "";
   if(answer.Length==0||answer.Contains(marker))return "";
   return answer;
 }
 static void Run(){
   var request=json.Deserialize<Dictionary<string,string>>(Console.ReadLine());
   string marker=request["marker"],prompt=request["prompt"];
   Check(Regex.IsMatch(marker,"^[A-F0-9]{12}$")&&prompt.Length<=18000,"网页输入超限");
   Check(!prompt.Contains("BEGIN"+marker)&&!prompt.Contains("END"+marker),"不允许复用结果标记");
   var send=Fill(prompt);
   var doc=Doc(true);
   Check(Tier(doc)==request["tier"]&&Model(doc)==request["model"],"套餐或模式发生变化");
   Check(Normalize(Value(Editor(doc)))==Normalize(prompt),"待发内容发生变化");
   Emit(new {sending=true});
   ((InvokePattern)send.GetCurrentPattern(InvokePattern.Pattern)).Invoke();
   string previous="";
   for(int i=0;i<95;i++){
     Thread.Sleep(1400);
     try {
       string text=ReadAnswer(marker);
       if(text.Length>0&&previous==text){
         Emit(new {text=text,session=Value(Doc(false))});
         return;
       }
       previous=text;
     }catch(ElementNotAvailableException){previous="";}
     catch(InvalidOperationException){previous="";}
     catch(Exception){if(i>12)throw;}
   }
   throw new Exception("未能确认完整回复，请查看独立窗口，勿重复提交");
 }
}
